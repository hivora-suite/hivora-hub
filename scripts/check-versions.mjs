// Checks the device ↔ CVE crossing by product and version (lib/vulns/versions.ts): node scripts/check-versions.mjs
import assert from "node:assert/strict";
import { cmpVersion, inRange, parseRanges, verdict, versionOf } from "../lib/vulns/versions.ts";

assert.equal(cmpVersion("7.4.10", "7.4.9"), 1, "numeric, not alphabetical");
assert.equal(cmpVersion("7.4", "7.4.0"), 0);
assert.equal(cmpVersion("10.2.9", "10.2.9-h1"), -1, "hotfix after its base");
assert.equal(cmpVersion("21.4R2", "21.4R3-S5"), -1, "Junos releases");
assert.equal(versionOf("v7.4.3 build 2573"), "7.4.3");
assert.equal(versionOf("Junos 21.4R3-S5"), "21.4R3-S5");
assert.equal(versionOf("inconnue"), "");
console.log("- versions compared part by part");

const read = (s) => parseRanges(s);
assert.deepEqual(read("FortiOS versions 7.4.x antérieures à 7.4.5"), [{ branch: "7.4", lt: "7.4.5" }]);
assert.deepEqual(read("FortiOS versions 7.2.x antérieures ou égales à 7.2.9"), [{ branch: "7.2", le: "7.2.9" }]);
assert.deepEqual(read("Cisco IOS XE versions 17.9.1 à 17.9.4"), [{ ge: "17.9.1", le: "17.9.4" }]);
assert.deepEqual(read("Junos OS versions antérieures à 21.4R3-S5"), [{ lt: "21.4R3-S5" }]);
assert.deepEqual(read("PAN-OS versions 10.2.x antérieures à 10.2.9-h1"), [{ branch: "10.2", lt: "10.2.9-h1" }]);
assert.deepEqual(read("FortiOS 6.4 toutes versions"), [{ branch: "6.4" }]);
assert.deepEqual(read("FortiProxy toutes versions"), [{ all: true }]);
assert.deepEqual(read("FortiOS versions 7.0.x postérieures ou égales à 7.0.5 et antérieures à 7.0.12"), [{ branch: "7.0", ge: "7.0.5", lt: "7.0.12" }]);
assert.deepEqual(read("Windows Server 2022 versions antérieures à 10.0.20348.2700"), [{ lt: "10.0.20348.2700" }], "a product number is not a version");
assert.deepEqual(read("FortiOS versions 7.4.x antérieures à 7.4.5, versions 7.2.x antérieures à 7.2.10 et versions 7.0.x"), [{ branch: "7.4", lt: "7.4.5" }, { branch: "7.2", lt: "7.2.10" }, { branch: "7.0" }]);
assert.equal(read("FortiOS sans le correctif de sécurité du 12 mars 2026"), null, "no known wording");
assert.equal(read("Se référer au bulletin de l'éditeur pour les versions vulnérables"), null);
assert.equal(read("FortiOS versions 7.4.x antérieures à 7.4.5 et 7.2.4 (build spécial)"), null, "a version left unexplained: not read");
assert.ok(inRange("7.4.3", { branch: "7.4", lt: "7.4.5" }) && !inRange("7.4.5", { branch: "7.4", lt: "7.4.5" }) && !inRange("7.2.1", { branch: "7.4", lt: "7.4.5" }));
assert.ok(inRange("17.9.4", { ge: "17.9.1", le: "17.9.4" }) && !inRange("17.9.5", { ge: "17.9.1", le: "17.9.4" }));
console.log("- CERT-FR wordings read into ranges, the unclear ones refused");

const fgt = (osVersion) => ({ vendor: "Fortinet", model: "FortiGate 100F", osVersion });
const fortios = [{ vendor: "Fortinet", product: "FortiOS", description: "FortiOS versions 7.4.x antérieures à 7.4.5, versions 7.2.x antérieures à 7.2.10" }];
assert.equal(verdict(fgt("7.4.3"), fortios), "hit");
assert.equal(verdict(fgt("7.4.5"), fortios), "out", "patched");
assert.equal(verdict(fgt("7.6.0"), fortios), "out", "branch not listed");
assert.equal(verdict(fgt(""), fortios), "check", "no version on the device");
assert.equal(verdict(fgt("build inconnu"), fortios), "check");
assert.equal(verdict(fgt("7.4.3"), [{ vendor: "Fortinet", product: "FortiWeb", description: "FortiWeb versions 7.4.x antérieures à 7.4.2" }]), "out", "another product of a known device");
assert.equal(verdict(fgt("7.4.3"), [{ vendor: "Fortinet", product: "FortiOS", description: "Se référer au bulletin de l'éditeur" }]), "check", "unreadable range");
assert.equal(verdict(fgt("7.4.3"), []), "check", "KEV or news only");
const odd = { vendor: "Acme", model: "Box 3000", osVersion: "2.1" };
assert.equal(verdict(odd, [{ vendor: "Acme", product: "AcmeOS", description: "AcmeOS versions antérieures à 3.0" }]), "check", "unknown model ↔ software: never out");
assert.equal(verdict({ ...odd, model: "AcmeOS appliance" }, [{ vendor: "Acme", product: "AcmeOS", description: "AcmeOS versions antérieures à 3.0" }]), "hit", "model names the product");
assert.equal(verdict({ vendor: "Cisco", model: "C9300-48P", osVersion: "17.9.3" }, [{ vendor: "Cisco", product: "IOS XE", description: "Cisco IOS XE versions 17.9.1 à 17.9.4" }]), "hit");
assert.equal(verdict({ vendor: "Palo Alto Networks", model: "PA-440", osVersion: "10.2.9" }, [{ vendor: "Palo Alto Networks", product: "PAN-OS", description: "PAN-OS versions 10.2.x antérieures à 10.2.9-h1" }]), "hit");
console.log("- verdict per device: hit, out, or check when in doubt");
console.log("check-versions: ok");
