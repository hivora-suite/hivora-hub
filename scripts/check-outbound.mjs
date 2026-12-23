// Checks what the server may connect to for a user (lib/server/outbound.ts): node scripts/check-outbound.mjs
import assert from "node:assert/strict";
import { downloadPublic, isPublicAddress } from "../lib/server/outbound.ts";

for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001::1", "not-an-ip"]) assert.equal(isPublicAddress(ip), false, ip);
for (const ip of ["8.8.8.8", "172.32.0.1", "192.169.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4007::1"]) assert.equal(isPublicAddress(ip), true, ip);
console.log("- public and internal addresses told apart");

// Literal, odd spellings, and a name that resolves to this machine (checked at connection time).
for (const url of ["http://127.0.0.1/", "http://0x7f.1/", "http://2130706433/", "http://[::1]/", "http://[::ffff:7f00:1]/", "http://localhost/", "https://localhost/"]) {
  await assert.rejects(downloadPublic(url, { maxBytes: 1000 }), /not allowed/, url);
}
await assert.rejects(downloadPublic("file:///etc/passwd", { maxBytes: 1000 }), /http\(s\) only/);
console.log("- internal targets refused, however written");
console.log("check-outbound: ok");
