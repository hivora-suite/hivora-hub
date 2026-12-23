// Checks organisations, sites, site diagrams and devices (lib/server/orgs.mjs) on a throwaway database:
// node scripts/check-orgs.mjs   (no server needed; prints "check-orgs: ok" or exits 1)
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "hub-orgs-"));
const keyFile = join(root, "master_key");
writeFileSync(keyFile, randomBytes(32).toString("base64"), { mode: 0o600 });
process.env.HIVORA_HUB_DB = join(root, "data", "hub.db");
process.env.HIVORA_HUB_KEY_FILE = keyFile;
const vault = await import("../lib/server/vault.mjs");
const o = await import("../lib/server/orgs.mjs");
const step = (name) => console.log(`- ${name}`);
const code = (fn, c) => assert.throws(fn, (e) => e.code === c, c);

vault.unlockFromFile();
const db = vault.openDatabase();

step("demo data once per database, documentation ranges only");
assert.equal(o.seedDemo(db), true);
assert.equal(o.seedDemo(db), false);
assert.deepEqual(o.listOrgs(db).map((x) => [x.slug, x.sites]), [["hivora", 2]]);
assert.deepEqual(o.getOrg(db, "hivora").sites.map((s) => s.slug), ["datacenter", "siege"]);
assert.match(JSON.stringify(o.getOrg(db, "hivora")), /192\.0\.2\.0\/24.*example\.com/);
o.deleteSite(db, o.orgRow(db, "hivora").id, "siege");
o.deleteSite(db, o.orgRow(db, "hivora").id, "datacenter");
o.deleteOrg(db, "hivora");
assert.equal(o.seedDemo(db), false, "deleted demo comes back");

step("organisations: slug from the name, unique, kept on rename, validated");
const acme = o.createOrg(db, { name: "  Acmé Corp  ", description: "x" });
assert.equal(acme.slug, "acme-corp");
assert.equal(acme.name, "Acmé Corp");
code(() => o.createOrg(db, { name: "ACME corp" }), "name_taken");
code(() => o.createOrg(db, { name: "" }), "invalid_field");
code(() => o.createOrg(db, { name: "<script>" }), "invalid_field");
code(() => o.createOrg(db, { name: "!!!" }), "invalid_field");
code(() => o.createOrg(db, { name: "x".repeat(101) }), "invalid_field");
assert.equal(o.updateOrg(db, "acme-corp", { name: "Acme Group" }).slug, "acme-corp");
code(() => o.getOrg(db, "nope"), "not_found");

step("sites: unique per organisation, status checked, an organisation with sites is not deleted");
const orgId = o.orgRow(db, "acme-corp").id;
const site = o.createSite(db, orgId, { name: "Paris 1", address: "1 rue de l'Exemple" });
assert.deepEqual([site.slug, site.status, site.hasDiagram], ["paris-1", "active", false]);
code(() => o.createSite(db, orgId, { name: "paris 1" }), "name_taken");
code(() => o.createSite(db, orgId, { name: "Lyon", status: "gone" }), "invalid_field");
assert.equal(o.updateSite(db, orgId, "paris-1", { status: "planned" }).status, "planned");
const other = o.createOrg(db, { name: "Other" });
assert.equal(o.createSite(db, o.orgRow(db, other.slug).id, { name: "Paris 1" }).slug, "paris-1", "same name in another organisation");
code(() => o.deleteOrg(db, "acme-corp"), "org_not_empty");

step("diagram: versioned saves, a concurrent save is a 409, size and shape checked");
const siteId = o.siteRow(db, orgId, "paris-1").id;
assert.equal(o.getDiagram(db, siteId).version, 0);
const scene = JSON.stringify({ elements: [{ id: "a", type: "rectangle" }], appState: {} });
assert.equal(o.saveDiagram(db, siteId, scene, 0, "alice").version, 1);
code(() => o.saveDiagram(db, siteId, scene, 0, "bob"), "version_conflict");
assert.equal(o.saveDiagram(db, siteId, scene, 1, "bob").version, 2);
const d = o.getDiagram(db, siteId);
assert.deepEqual([d.scene, d.version, d.updatedBy], [scene, 2, "bob"]);
assert.equal(o.getSite(db, orgId, "paris-1").hasDiagram, true);
code(() => o.saveDiagram(db, siteId, "not json", 2, "bob"), "invalid_diagram");
code(() => o.saveDiagram(db, siteId, JSON.stringify({ elements: {} }), 2, "bob"), "invalid_diagram");
code(() => o.saveDiagram(db, siteId, JSON.stringify({ elements: [], pad: "x".repeat(o.MAX_SCENE_BYTES) }), 2, "bob"), "diagram_too_large");

step("diagram history: autosaves grouped by HISTORY_GAP and author, bounded, restore keeps the replaced version");
const vers = () => o.listDiagramHistory(db, siteId).map((h) => h.version);
assert.deepEqual(o.listDiagramHistory(db, siteId).map((h) => [h.version, h.elements, h.updatedBy]), [[1, 1, "alice"]], "another author: v1 kept");
const B = o.getDiagram(db, siteId).updatedAt; // v2
const G = o.HISTORY_GAP;
o.saveDiagram(db, siteId, scene, 2, "bob", { now: B + 1000 }); // v3
o.saveDiagram(db, siteId, scene, 3, "bob", { now: B + G }); // v4
assert.deepEqual(vers(), [1], "autosaves within the gap are grouped");
o.saveDiagram(db, siteId, scene, 4, "bob", { now: B + G + 1000 }); // v5: v4 is a gap after the last entry
assert.deepEqual(vers(), [4, 1]);
const two = JSON.stringify({ elements: [{ id: "a" }, { id: "b" }], appState: {} });
o.saveDiagram(db, siteId, two, 5, "bob", { now: B + G + 2000 }); // v6
assert.deepEqual(vers(), [4, 1]);
code(() => o.restoreDiagram(db, siteId, 1, 5, "bob"), "version_conflict");
code(() => o.restoreDiagram(db, siteId, 99, 6, "bob"), "not_found");
assert.equal(o.restoreDiagram(db, siteId, 1, 6, "bob").version, 7);
assert.equal(o.getDiagram(db, siteId).scene, o.getDiagramVersion(db, siteId, 1).scene, "restored");
assert.deepEqual(o.listDiagramHistory(db, siteId)[0], { version: 6, elements: 2, updatedAt: B + G + 2000, updatedBy: "bob" }, "the replaced version is kept");
assert.equal(JSON.stringify(o.listDiagramHistory(db, siteId)).includes("scene"), false, "the list carries no scene");
for (let v = 7; v < 7 + o.HISTORY_KEEP + 5; v++) o.saveDiagram(db, siteId, scene, v, "bob", { keep: true });
assert.equal(vers().length, o.HISTORY_KEEP, "bounded");
assert.equal(vers()[0], 6 + o.HISTORY_KEEP + 5, "newest kept, oldest dropped");

step("devices: validated, unique per site, paginated, searchable");
const dv = await import("../lib/server/devices.mjs");
const sw = dv.createDevice(db, orgId, siteId, { name: "sw-core-01", role: "switch", vendor: "Cisco", model: "C9300", mgmtIp: "192.0.2.10", secrets: { username: "netadmin", password: "S3cret-pass!", snmpCommunity: "c0mmunity" } });
assert.equal(sw.hasSecrets, true);
assert.equal(sw.secrets, undefined, "secrets never in a response");
code(() => dv.createDevice(db, orgId, siteId, { name: "SW-CORE-01" }), "name_taken");
code(() => dv.createDevice(db, orgId, siteId, { name: "x", mgmtIp: "999.1.1.1" }), "invalid_field");
code(() => dv.createDevice(db, orgId, siteId, { name: "x", role: "toaster" }), "invalid_field");
code(() => dv.createDevice(db, orgId, siteId, { name: "x", secrets: { token: "y" } }), "invalid_field");
code(() => dv.createDevice(db, orgId, siteId, { name: "" }), "invalid_field");
const fw = dv.createDevice(db, orgId, siteId, { name: "fw-01", role: "firewall", vendor: "Fortinet", mgmtIp: "2001:db8::1" });
assert.equal(fw.hasSecrets, false);
let page = dv.listDevices(db, siteId);
assert.deepEqual([page.total, page.items.map((d) => d.name)], [2, ["fw-01", "sw-core-01"]]);
assert.equal(JSON.stringify(page).includes("netadmin"), false, "list without secrets");
assert.deepEqual(dv.listDevices(db, siteId, { q: "cisco" }).items.map((d) => d.name), ["sw-core-01"]);
assert.deepEqual(dv.listDevices(db, siteId, { q: "%" }).total, 0, "LIKE wildcards escaped");
assert.equal(o.getSite(db, orgId, "paris-1").devices, 2);

step("device secrets: sealed with the organisation's key, bound to the device, revealed on demand");
const raw = db.prepare("SELECT secrets FROM device WHERE id = ?").get(sw.id).secrets;
assert.equal(/netadmin|S3cret|c0mmunity/.test(raw), false);
assert.deepEqual(dv.revealSecrets(db, orgId, siteId, sw.id), { username: "netadmin", password: "S3cret-pass!", snmpCommunity: "c0mmunity" });
db.prepare("UPDATE device SET secrets = ? WHERE id = ?").run(raw, fw.id);
assert.throws(() => dv.revealSecrets(db, orgId, siteId, fw.id), "moved to another device: refused (AAD)");
const keyOrg = o.createOrg(db, { name: "Key Org" });
const otherId = o.orgRow(db, keyOrg.slug).id;
assert.notEqual(o.orgKeyOf(db, otherId), o.orgKeyOf(db, orgId));
assert.throws(() => vault.openForOrg(o.orgKeyOf(db, otherId), otherId, raw, `device:${sw.id}:secrets`), "another organisation's key: refused");
assert.throws(() => vault.openForOrg(o.orgKeyOf(db, orgId), otherId, raw, `device:${sw.id}:secrets`), "key unwrapped for another organisation: refused");
o.deleteOrg(db, keyOrg.slug);
dv.updateDevice(db, orgId, siteId, fw.id, { secrets: null, vendor: "Fortinet Inc" });
assert.equal(dv.listDevices(db, siteId, { q: "fw" }).items[0].hasSecrets, false);
dv.updateDevice(db, orgId, siteId, sw.id, { model: "C9300-48P" });
assert.equal(dv.revealSecrets(db, orgId, siteId, sw.id).username, "netadmin", "secrets kept when not sent");
assert.deepEqual(dv.vendorInventory(db).map((v) => [v.vendor, v.model, v.devices, v.sites[0]]), [["Cisco", "C9300-48P", 1, "acme-corp/paris-1"], ["Fortinet Inc", "", 1, "acme-corp/paris-1"]]);
const twin = dv.createDevice(db, orgId, siteId, { name: "sw-core-02", vendor: "cisco", model: "c9300-48p", osVersion: "17.9.3" });
dv.updateDevice(db, orgId, siteId, sw.id, { osVersion: "17.9.3" });
assert.deepEqual(dv.vendorInventory(db).find((v) => v.model.toLowerCase() === "c9300-48p")?.devices, 2, "grouped by vendor, model and version, any case");
dv.deleteDevice(db, siteId, twin.id);

step("racks: unique per site, devices placed inside, no shared unit, height kept above devices");
const rk = await import("../lib/server/racks.mjs");
const r1 = rk.createRack(db, siteId, { name: "R1", height: 12 });
assert.deepEqual([r1.height, r1.devices], [12, []]);
assert.equal(rk.createRack(db, siteId, { name: "R2" }).height, 42, "42U by default");
code(() => rk.createRack(db, siteId, { name: "r1" }), "name_taken");
code(() => rk.createRack(db, siteId, { name: "R3", height: 0 }), "invalid_field");
code(() => rk.createRack(db, siteId, { name: "R3", height: 61 }), "invalid_field");
const placed = dv.updateDevice(db, orgId, siteId, sw.id, { rackId: r1.id, rackU: 10, uHeight: 2 });
assert.deepEqual([placed.rackId, placed.rackU, placed.uHeight], [r1.id, 10, 2]);
assert.equal(dv.revealSecrets(db, orgId, siteId, sw.id).username, "netadmin", "placing keeps the secrets");
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: r1.id, rackU: 11 }), "rack_overlap");
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: r1.id, rackU: 9, uHeight: 2 }), "rack_overlap");
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: r1.id, rackU: 12, uHeight: 2 }), "invalid_field");
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: r1.id }), "invalid_field");
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: 9999, rackU: 1 }), "not_found");
const elsewhere = rk.createRack(db, o.siteRow(db, o.orgRow(db, other.slug).id, "paris-1").id, { name: "X" });
code(() => dv.updateDevice(db, orgId, siteId, fw.id, { rackId: elsewhere.id, rackU: 1 }), "not_found");
dv.updateDevice(db, orgId, siteId, fw.id, { rackId: r1.id, rackU: 9 });
dv.updateDevice(db, orgId, siteId, sw.id, { rackU: 11 }); // moves within its rack, its own units free
assert.deepEqual(rk.listRacks(db, siteId).find((r) => r.id === r1.id).devices.map((d) => [d.name, d.rackU, d.uHeight]), [["fw-01", 9, 1], ["sw-core-01", 11, 2]]);
code(() => rk.updateRack(db, siteId, r1.id, { height: 11 }), "rack_too_small");
assert.equal(rk.updateRack(db, siteId, r1.id, { height: 12, name: "R1-bis" }).name, "R1-bis");
assert.equal(o.getSite(db, orgId, "paris-1").racks, 2);
dv.updateDevice(db, orgId, siteId, fw.id, { rackId: null });
assert.deepEqual([dv.listDevices(db, siteId, { q: "fw" }).items[0].rackId, dv.listDevices(db, siteId, { q: "fw" }).items[0].rackU], [null, null], "taken out of its rack");
rk.deleteRack(db, siteId, r1.id);
assert.equal(dv.listDevices(db, siteId, { q: "sw" }).items[0].rackId, null, "rack deleted: its devices stay on the site");
code(() => rk.deleteRack(db, siteId, r1.id), "not_found");

step("deleting a site: refused while it has devices, then its diagram goes with it");
code(() => o.deleteSite(db, orgId, "paris-1"), "site_not_empty");
dv.deleteDevice(db, siteId, sw.id);
dv.deleteDevice(db, siteId, fw.id);
code(() => dv.deleteDevice(db, siteId, fw.id), "not_found");
o.deleteSite(db, orgId, "paris-1");
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM site_diagram").get().n, 0);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM site_diagram_history").get().n, 0);
o.deleteOrg(db, "acme-corp");

db.close();
rmSync(root, { recursive: true, force: true });
console.log("check-orgs: ok");
