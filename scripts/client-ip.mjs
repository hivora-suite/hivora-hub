// Preloaded by the server (node --import): Next does not give route handlers the client address.
// Every request gets X-Hub-Client-IP from its socket, overwriting whatever the client sent.
import http from "node:http";

process.env.HIVORA_HUB_CLIENT_IP = "1"; // lib/server/audit.ts trusts the header only then
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, req, ...rest) {
  if (event === "request") req.headers["x-hub-client-ip"] = req.socket?.remoteAddress?.replace(/^::ffff:/, "") ?? "";
  return emit.call(this, event, req, ...rest);
};
