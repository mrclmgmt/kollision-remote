/* KOLLISION ENT. — Phone Remote (big-screen side)
 *
 * Usage on any page of the site:
 *   <script src="/kollision-remote.js"></script>
 *   <script>
 *     const remote = KollisionRemote.init({
 *       worlds: [{ id: "vinyl", name: "Vinyl Room" }, { id: "flow", name: "THE FLOW" }],
 *       current: "vinyl",
 *       onWorld: (id) => goToWorld(id),   // your existing world-switch function
 *     });
 *     // If the user switches worlds on the screen itself, tell the phones:
 *     remote.setCurrent("flow");
 *
 *   Game controls: give a world  controls: "game"  and phones show a gamepad
 *   while that world is on screen. Read it two ways:
 *     onInput: (e) => {...}   // e = { p, x, y } or { p, btn, down }
 *     remote.pad              // polled in your game loop:
 *                             // { x, y, gas, brake, buttons: { horn: true, ... } }
 *   Buttons: gas, brake, action (enter/exit car), horn, camera, song
 *   </script>
 */
(function () {
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
  const QR_LIB = "/qrcode.min.js"; // bundled copy of qrcode-generator 1.4.4 (MIT)

  function makeCode() {
    try {
      const saved = sessionStorage.getItem("kollision-remote-room");
      if (saved) return saved;
    } catch {}
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
    try { sessionStorage.setItem("kollision-remote-room", code); } catch {}
    return code;
  }

  function loadQr() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = QR_LIB;
      s.onload = () => res(window.qrcode);
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  const CSS = `
  .kr-badge{position:fixed;right:18px;bottom:18px;z-index:99999;display:flex;align-items:center;gap:8px;
    padding:10px 14px;border-radius:999px;background:rgba(10,10,12,.72);color:#fff;border:1px solid rgba(255,255,255,.18);
    font:600 13px/1 system-ui,-apple-system,sans-serif;letter-spacing:.08em;cursor:pointer;backdrop-filter:blur(10px);
    -webkit-backdrop-filter:blur(10px)}
  .kr-dot{width:8px;height:8px;border-radius:50%;background:#666;box-shadow:0 0 0 0 transparent;transition:.3s}
  .kr-dot.on{background:#3cff9e;box-shadow:0 0 10px #3cff9e}
  .kr-overlay{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;
    background:rgba(0,0,0,.78);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
  .kr-overlay.open{display:flex}
  .kr-card{background:#0b0b0d;color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:22px;padding:28px 30px;
    text-align:center;font-family:system-ui,-apple-system,sans-serif;max-width:340px}
  .kr-card h3{margin:0 0 4px;font-size:13px;letter-spacing:.3em;font-weight:700}
  .kr-card p{margin:0 0 18px;color:#aaa;font-size:13px}
  .kr-qr{background:#fff;border-radius:14px;padding:12px;display:inline-block;line-height:0}
  .kr-qr svg{width:220px;height:220px}
  .kr-code{margin-top:16px;font:700 28px/1 ui-monospace,Menlo,monospace;letter-spacing:.3em}
  .kr-url{margin-top:8px;color:#888;font-size:11px;word-break:break-all}
  .kr-close{margin-top:18px;background:none;border:1px solid rgba(255,255,255,.25);color:#fff;border-radius:999px;
    padding:8px 18px;font-size:12px;letter-spacing:.15em;cursor:pointer}`;

  function init(opts) {
    const worlds = opts.worlds || [];
    let current = opts.current || (worlds[0] && worlds[0].id) || null;
    const onWorld = opts.onWorld || function () {};
    const onInput = opts.onInput || function () {};
    // Combined state of all connected controllers (last joystick wins).
    const pad = { x: 0, y: 0, gas: false, brake: false, buttons: {}, players: {} };
    const room = opts.room || makeCode();
    const base = opts.origin || location.origin;
    const remoteUrl = `${base}/remote?room=${room}`;
    const wsUrl = `${base.replace(/^http/, "ws")}/remote/ws?room=${room}&role=display`;

    // --- UI ---
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    const badge = document.createElement("button");
    badge.className = "kr-badge";
    badge.innerHTML = `<span class="kr-dot"></span><span class="kr-label">REMOTE</span>`;
    const overlay = document.createElement("div");
    overlay.className = "kr-overlay";
    overlay.innerHTML = `<div class="kr-card"><h3>KOLLISION REMOTE</h3>
      <p>Scan with your phone camera to take control</p>
      <div class="kr-qr"></div><div class="kr-code">${room}</div>
      <div class="kr-url">${remoteUrl}</div>
      <button class="kr-close">CLOSE</button></div>`;
    if (!opts.hideBadge) document.body.appendChild(badge);
    document.body.appendChild(overlay);
    const dot = badge.querySelector(".kr-dot");
    const label = badge.querySelector(".kr-label");

    function open() { overlay.classList.add("open"); }
    function close() { overlay.classList.remove("open"); }
    badge.onclick = open;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };
    overlay.querySelector(".kr-close").onclick = close;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if ((e.key === "r" || e.key === "R") && !/input|textarea/i.test(e.target.tagName)) {
        overlay.classList.contains("open") ? close() : open();
      }
    });

    loadQr().then((qrcode) => {
      const qr = qrcode(0, "M");
      qr.addData(remoteUrl);
      qr.make();
      overlay.querySelector(".kr-qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
    }).catch(() => {
      overlay.querySelector(".kr-qr").textContent = "Open the link below on your phone";
    });

    // --- Connection ---
    let ws, retry = 0, pingTimer;
    function sendState() {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "state", worlds, current }));
    }
    function connect() {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => { retry = 0; sendState(); clearInterval(pingTimer);
        pingTimer = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 25000); };
      ws.onmessage = (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === "go" && worlds.some((w) => w.id === msg.world)) {
          current = msg.world;
          onWorld(msg.world);
          sendState();
        } else if (msg.type === "input") {
          const pl = pad.players[msg.p] || (pad.players[msg.p] = { x: 0, y: 0, buttons: {} });
          if ("x" in msg) { pl.x = pad.x = msg.x; pl.y = pad.y = msg.y; }
          if (msg.btn) {
            pl.buttons[msg.btn] = msg.down;
            pad.buttons[msg.btn] = Object.values(pad.players).some((q) => q.buttons[msg.btn]);
            pad.gas = !!pad.buttons.gas; pad.brake = !!pad.buttons.brake;
          }
          onInput(msg);
          window.dispatchEvent(new CustomEvent("kollision:input", { detail: msg }));
        } else if (msg.type === "remotes") {
          if (msg.count === 0) { pad.x = pad.y = 0; pad.gas = pad.brake = false; pad.buttons = {}; pad.players = {}; }
          dot.classList.toggle("on", msg.count > 0);
          label.textContent = msg.count > 0 ? `${msg.count} REMOTE${msg.count > 1 ? "S" : ""}` : "REMOTE";
          if (msg.count > 0) close();
        }
      };
      ws.onclose = () => {
        clearInterval(pingTimer);
        dot.classList.remove("on");
        setTimeout(connect, Math.min(1000 * 2 ** retry++, 15000));
      };
    }
    connect();

    return {
      room, remoteUrl, pad,
      open, close,
      setCurrent(id) { current = id; sendState(); },
      setWorlds(list, cur) { worlds.length = 0; worlds.push(...list); if (cur) current = cur; sendState(); },
    };
  }

  window.KollisionRemote = { init };
})();
