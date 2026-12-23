// Checks the old-inventory import mapping (lib/legacy/import.ts): node scripts/check-legacy.mjs
import assert from "node:assert/strict";
import { assetToDevice, diagramToScene } from "../lib/legacy/import.ts";

const asset = { id: "a", name: " fw-01 ", type: "ap", hostname: "fw01.example.com", ips: ["192.0.2.10/24", "2001:db8::1/64"], vlans: [10, 20], os: "FortiOS 7.4", role: "edge", env: "prod", site: "Paris", rack: "R1", tags: ["dmz"], notes: "old note", diagramIds: [], createdAt: 0, updatedAt: 0 };
const d = assetToDevice(asset);
assert.equal(d.name, "fw-01");
assert.equal(d.role, "access-point", "types renamed to the server roles");
assert.equal(d.mgmtIp, "192.0.2.10", "first IP, prefix removed");
assert.equal(d.osVersion, "FortiOS 7.4");
for (const s of ["fw01.example.com", "2001:db8::1/64", "VLAN : 10, 20", "Rôle : edge", "prod", "Paris", "R1", "dmz", "old note"]) assert.ok(d.notes.includes(s), s);
assert.equal(assetToDevice({ ...asset, ips: ["999.1.1.1", "not an ip"] }).mgmtIp, "", "no valid address: none");
assert.equal(assetToDevice({ ...asset, type: "database" }).role, "server");
console.log("- assets: role, management address, the rest in the notes");

const scene = JSON.parse(diagramToScene({ id: "x", name: "LAN", elements: [{ id: "e1" }], appState: { viewBackgroundColor: "#fff" }, files: { f1: { dataURL: "data:image/png;base64,AA==", mimeType: "image/png" } }, assetBindings: [], version: 3, createdAt: 1, updatedAt: 2 }));
assert.equal(scene.type, "excalidraw");
assert.deepEqual(scene.elements, [{ id: "e1" }]);
assert.deepEqual(scene.files.f1, { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AA==", created: 2 });
console.log("- diagrams: Excalidraw file format");
console.log("check-legacy: ok");
