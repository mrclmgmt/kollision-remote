# KOLLISION Phone Remote

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/mrclmgmt/kollision-remote)

Use your phone to control kollisionent.com on a big screen: switch between worlds, and play the SIDE$ game with a gamepad.

## What's in here

| File | What it does |
|---|---|
| `src/remote-room.js` | Cloudflare Durable Object that connects the screen and the phones in a "room" |
| `public/remote.html` | The phone controller: a world menu that turns into a gamepad in the SIDE$ game |
| `public/kollision-remote.js` | Script for the big screen: shows the QR code, receives commands |
| `public/qrcode.min.js` | QR code generator (qrcode-generator 1.4.4, MIT) |
| `public/remote-demo.html` | Test screen with 5 placeholder worlds and a drivable car |
| `src/index.js`, `wrangler.toml` | Standalone test Worker. The live site doesn't need these. |

## Try it first (separate from the live site)

Tap the **Deploy to Cloudflare** button above and sign in. It creates a separate Worker
called `kollision-remote` with its own workers.dev link. No Wrangler needed.
Open `https://kollision-remote.<you>.workers.dev/remote-demo.html` on a laptop or TV,
scan the QR code with your iPhone, and tap SIDE$ GAME to get the gamepad.

## Add it to kollisionent.com (after you approve)

1. Copy `src/remote-room.js` into the site's Worker, and in its main file:
   ```js
   import { RemoteRoom, handleRemote } from "./remote-room.js";
   export { RemoteRoom };
   // at the top of fetch():
   const r = await handleRemote(request, env); if (r) return r;
   ```
2. Add the Durable Object binding + migration from `wrangler.toml` to the site's config.
3. Copy `remote.html`, `kollision-remote.js`, `qrcode.min.js` into the site's static assets.
4. On the experience page, after your world-switch code exists:
   ```html
   <script src="/kollision-remote.js"></script>
   <script>
     const remote = KollisionRemote.init({
       worlds: [
         { id: "vinyl",    name: "Vinyl Room" },
         { id: "flow",     name: "THE FLOW" },
         { id: "graffiti", name: "GRAFFITI LAB" },
         { id: "mantras",  name: "Mantras" },
         { id: "sides",    name: "SIDE$ GAME", controls: "game" },
       ],
       current: "vinyl",
       onWorld: (id) => goToWorld(id),          // your existing function
       onInput: (e) => {                        // one-shot game buttons
         if (e.down && e.btn === "horn")   honk();
         if (e.down && e.btn === "action") toggleCar();
         if (e.down && e.btn === "song")   nextSong();
         if (e.down && e.btn === "camera") nextCamera();
       },
     });
     // In the game's animation loop, read the held controls:
     //   remote.pad.x  (-1 left … 1 right)   remote.pad.y  (-1 back … 1 forward)
     //   remote.pad.gas / remote.pad.brake   (true while held)
     // If someone switches worlds with the mouse, keep the phones in sync:
     //   remote.setCurrent("flow");
   </script>
   ```

## Screen page (your real worlds)

Open `/screen.html` on the big screen and click START, then scan the QR code.
- **Vinyl Room** (`/vinyl-room/`, test copy, not on kollisionent.com): the phone gets
  ◀ RECORD / RECORD ▶ (flip + preview), DROP NEEDLE, STOP, SCRATCH, FREEZE.
  It runs as `/vinyl-room/index.html#screen`: the 3D room full screen, driven by the phone.
  The original two-window camera version still works at `/vinyl-room/`.
- **SIDE$ Journey / SIDE$ GAME / The Future** load the live kollisionent.com pages.
- Worlds can use `controls: "buttons"` with their own `buttons: [{ id, label }]`.

## Game controller

The phone shows the gamepad automatically while a world marked `controls: "game"` is on screen.
- **Joystick:** steer the car, or walk when you're on foot
- **GAS / BRAKE:** held buttons
- **ENTER / EXIT:** get in or out of the SIDE$ car
- **HORN, CAM, NEXT SONG:** tap
- **◀ WORLDS:** go back to the world menu

Turn the phone sideways for the full controller layout. Each phone has its own player ID
(`e.p`, `remote.pad.players`), ready for SIDE$ multiplayer later.

## Shortcuts on the big screen
- Press **R** to show or hide the QR code
- If scanning doesn't work, open kollisionent.com/remote on the phone and type the 6-character code

## Offline Mac app (no internet)

`offline/server.js` does Cloudflare's job on the laptop: it serves the pages and runs the rooms.
Build with [Bun](https://bun.sh): `./offline/build.sh` → `offline/dist/kollision-remote-arm64` and `-intel`.
Phone and Mac join the same Wi-Fi (or the Mac joins the iPhone's hotspot); the QR code shows the Mac's Wi-Fi address.
