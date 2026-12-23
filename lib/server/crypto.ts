// Session tokens and sealing helpers; keys live in lib/server/vault.mjs.
import { createHash, randomBytes } from "node:crypto";
export { lookupHash, open, seal } from "./vault.mjs";

/** Session tokens are 256-bit random: a plain SHA-256 is enough to store them. */
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
