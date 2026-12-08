// Standalone test Worker. On the real site, copy just the two lines that use
// handleRemote into your existing fetch handler and export RemoteRoom.
import { RemoteRoom, handleRemote } from "./remote-room.js";

export { RemoteRoom };

export default {
  async fetch(request, env) {
    const r = await handleRemote(request, env);
    if (r) return r;
    return env.ASSETS.fetch(request);
  },
};
