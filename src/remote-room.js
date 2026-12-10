// KOLLISION ENT. — Phone Remote
// Durable Object that pairs one "display" (the big screen) with any number of
// "remote" phones in a room identified by a short code.
//
// Messages
//   display -> room : { type: "state", worlds: [{id, name}], current: "id" }
//   remote  -> room : { type: "go", world: "id" }
//                     { type: "input", x, y }            joystick, -1..1
//                     { type: "input", btn, down }       game button press/release
//   room -> display : { type: "go", world: "id" } | { type: "remotes", count: n }
//                     { type: "input", p: "playerId", ... }
//   Worlds can set controls: "game" (gamepad) or "buttons" + buttons: [{id,label}] (custom pad),
//   and upload: { label, slots: [...] } so phones can send a song file to the screen.
//   remote  -> room : { type: "file", id, seq, total, slot, name, mime, data(base64 chunk) }
//   display -> room : { type: "fileStatus", id, ok, msg }   (relayed to phones)
//   room -> remote  : { type: "state", ... } | { type: "display", online: bool }

export class RemoteRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "display" ? "display" : "remote";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // Hibernation API: the room sleeps (and costs nothing) between messages.
    const pid = crypto.randomUUID().slice(0, 8);
    this.state.acceptWebSocket(server, [role, "p:" + pid]);

    if (role === "remote") {
      const saved = await this.state.storage.get("state");
      if (saved) server.send(JSON.stringify(saved));
      server.send(JSON.stringify({ type: "display", online: this.count("display") > 0 }));
    } else {
      this.send("remote", { type: "display", online: true });
    }
    this.sendRemoteCount();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1_000_000) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const role = this.state.getTags(ws)[0];

    if (role === "display" && msg.type === "state" && Array.isArray(msg.worlds)) {
      const clean = {
        type: "state",
        worlds: msg.worlds.slice(0, 24).map((w) => ({
          id: String(w.id).slice(0, 64),
          name: String(w.name ?? w.id).slice(0, 64),
          controls: ["game", "buttons"].includes(w.controls) ? w.controls : "menu",
          hidden: w.hidden ? true : undefined,
          buttons: Array.isArray(w.buttons)
            ? w.buttons.slice(0, 12).map((b) => ({ id: String(b.id).slice(0, 24), label: String(b.label ?? b.id).slice(0, 32) }))
            : undefined,
          upload: w.upload && Array.isArray(w.upload.slots)
            ? { label: String(w.upload.label || "LOAD SONG").slice(0, 32), slots: w.upload.slots.slice(0, 12).map((x) => String(x).slice(0, 40)) }
            : undefined,
        })),
        current: msg.current ? String(msg.current).slice(0, 64) : null,
      };
      await this.state.storage.put("state", clean);
      this.send("remote", clean);
    } else if (role === "remote" && msg.type === "go" && typeof msg.world === "string") {
      this.send("display", { type: "go", world: msg.world.slice(0, 64) });
    } else if (role === "remote" && msg.type === "file" && typeof msg.data === "string") {
      // Song upload from a phone: relay each chunk straight to the screen (nothing is stored).
      const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
      this.send("display", {
        type: "file",
        id: String(msg.id).slice(0, 24),
        seq: int(msg.seq, 1000), total: int(msg.total, 1000), slot: int(msg.slot, 11),
        name: String(msg.name || "song").slice(0, 120), mime: String(msg.mime || "").slice(0, 60),
        data: msg.data,
      });
    } else if (role === "display" && msg.type === "fileStatus") {
      this.send("remote", { type: "fileStatus", id: String(msg.id).slice(0, 24), ok: !!msg.ok, msg: String(msg.msg || "").slice(0, 160) });
    } else if (role === "remote" && msg.type === "input") {
      const p = (this.state.getTags(ws)[1] || "p:?").slice(2);
      const out = { type: "input", p };
      const clamp = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
      if ("x" in msg || "y" in msg) { out.x = clamp(msg.x); out.y = clamp(msg.y); }
      if (typeof msg.btn === "string") { out.btn = msg.btn.slice(0, 24); out.down = !!msg.down; }
      this.send("display", out);
    } else if (msg.type === "ping") {
      ws.send('{"type":"pong"}');
    }
  }

  async webSocketClose(ws, code) {
    const role = this.state.getTags(ws)[0];
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch {}
    if (role === "display" && this.count("display", ws) === 0) {
      this.send("remote", { type: "display", online: false });
    }
    this.sendRemoteCount(ws);
  }

  async webSocketError(ws) {
    return this.webSocketClose(ws, 1011);
  }

  count(tag, except) {
    return this.state.getWebSockets(tag).filter((w) => w !== except).length;
  }

  send(tag, obj, except) {
    const s = JSON.stringify(obj);
    for (const w of this.state.getWebSockets(tag)) {
      if (w === except) continue;
      try { w.send(s); } catch {}
    }
  }

  sendRemoteCount(except) {
    this.send("display", { type: "remotes", count: this.count("remote", except) }, except);
  }
}

// Call this from your existing Worker's fetch handler:
//   const r = await handleRemote(request, env); if (r) return r;
export async function handleRemote(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/remote/ws") return null;
  const room = (url.searchParams.get("room") || "").toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(room)) return new Response("Bad room code", { status: 400 });
  if (request.headers.get("Upgrade") !== "websocket") {
    return new Response("Expected WebSocket", { status: 426 });
  }
  const stub = env.REMOTE_ROOMS.get(env.REMOTE_ROOMS.idFromName(room));
  return stub.fetch(request);
}
