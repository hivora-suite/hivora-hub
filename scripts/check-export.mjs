// Checks the rack drawing exported from the "Baies" tab (lib/export/racks-svg.ts): node scripts/check-export.mjs
import assert from "node:assert/strict";
import { esc, racksSvg } from "../lib/export/racks-svg.ts";

const dev = (id, name, rackU, uHeight, extra = {}) => ({ id, name, role: "switch", vendor: "Cisco", model: "C9300", status: "active", rackU, uHeight, ...extra });
const racks = [
  { id: 1, name: "R1 <A&B>", height: 12, notes: "", devices: [dev(1, "sw-core-01", 11, 2), dev(2, "fw-01", 1, 1, { role: "firewall", status: "planned" })], createdAt: 0, updatedAt: 0 },
  { id: 2, name: "R2", height: 42, notes: "", devices: [dev(3, "x".repeat(200), 5, 1, { status: "retired" })], createdAt: 0, updatedAt: 0 },
];
const { svg, width, height } = racksSvg(racks, { title: "Acme · Paris", subtitle: "Exporté le 20/12/2026", roles: { switch: "Commutateur", firewall: "Pare-feu" } });
assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
assert.equal(width, 32 * 2 + 2 * 380 + 48, "racks side by side");
assert.equal(height, 32 + 76 + 30 + 42 * 22 + 16 + 32, "as tall as the tallest rack");
assert.ok(svg.includes("R1 &#60;A&#38;B&#62;") && !svg.includes("<A&B>"), "text escaped");
assert.ok(svg.includes("sw-core-01") && svg.includes("Commutateur · Cisco · C9300") && svg.includes("Pare-feu"), "names, roles, vendor and model");
assert.ok(svg.includes("3/12 U") && svg.includes("1/42 U"), "occupation per rack");
assert.ok(svg.includes('stroke-dasharray="5 3"') && svg.includes('opacity="0.5"'), "planned dashed, retired faded");
assert.ok(svg.includes("…") && !svg.includes("x".repeat(100)), "long names cut");
// sw-core-01 fills U11-U12 of a 12U rack: its block starts at the top of the frame.
assert.ok(svg.includes(`y="${32 + 76 + 30 + 1}" width="346" height="42"`), "highest unit on top");
assert.equal(esc(`"'`), "&#34;&#39;");
assert.equal(racksSvg([], { title: "t", subtitle: "s", roles: {} }).width, 520, "no rack: still a valid picture");
console.log("check-export: ok");
