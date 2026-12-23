// Checks the "Failles" logic (lib/vulns/rows.ts): node scripts/check-vulns.mjs
import assert from "node:assert/strict";
import { nvdCve, nvdRanges } from "../lib/vulns/nvd.ts";
import { DEFAULT_FILTER, KNOWN_TECHS, certfrRef, sameTech, cveRows, concerns, filterRows, fleetDevices, priority, sameVendor, vendorCounts } from "../lib/vulns/rows.ts";

const now = Date.parse("2026-12-18T12:00:00Z");
const adv = (ref, kind, date, cves, vendor, product) => ({ ref, kind, link: `https://www.cert.cyber.gouv.fr/${kind}/${ref}/`, title: ref, date, updated: date, cves, risks: ["Exécution de code arbitraire à distance"], systems: [{ vendor, product, description: "" }], fetchedAt: now });
const advisories = [
  adv("CERTFR-2026-AVI-1", "avis", "2026-12-17", ["CVE-2026-1", "CVE-2026-2"], "Mitel", "OpenScape"),
  adv("CERTFR-2026-AVI-2", "avis", "2026-11-01", ["CVE-2026-3"], "Microsoft", "Windows"),
  adv("CERTFR-2026-ALE-1", "alerte", "2026-12-10", ["CVE-2026-2"], "mitel", "OpenScape"),
];
const kev = [
  { cve: "CVE-2026-2", vendor: "Mitel", product: "OpenScape", added: "2026-12-12", ransomware: false },
  { cve: "CVE-2026-9", vendor: "Barracuda Networks", product: "ESG", added: "2026-12-17", ransomware: true },
  { cve: "CVE-2019-1", vendor: "Old", product: "Old", added: "2019-01-01", ransomware: false },
];
const epss = [{ cve: "CVE-2026-1", epss: 0.9, percentile: 0.99, fetchedAt: now }, { cve: "CVE-2026-3", epss: 0.2, percentile: 0.5, fetchedAt: now }];

const rows = cveRows(advisories, kev, epss, now);
const by = Object.fromEntries(rows.map((r) => [r.cve, r]));
assert.deepEqual(Object.keys(by).sort(), ["CVE-2026-1", "CVE-2026-2", "CVE-2026-3", "CVE-2026-9"], "old KEV entries stay out");
assert.equal(by["CVE-2026-2"].alert, true);
assert.equal(by["CVE-2026-2"].advisories.length, 2);
assert.deepEqual(by["CVE-2026-2"].vendors, ["Mitel"], "vendors merged case-insensitively");
assert.equal(by["CVE-2026-2"].date, "2026-12-17", "latest of its advisories and KEV addition");
assert.equal(by["CVE-2026-9"].date, "2026-12-17", "KEV-only: its addition date");
assert.equal(by["CVE-2026-2"].first, "2026-12-10", "sortie: earliest of its advisories and KEV addition");
assert.equal(by["CVE-2026-9"].kev.ransomware, true);
console.log("- rows: one per CVE, merged from CERT-FR, recent KEV and EPSS");

const f = (over, watch = []) => filterRows(rows, { ...DEFAULT_FILTER, essential: false, days: null, sort: "priority", ...over }, watch, now).map((r) => r.cve);
assert.deepEqual(f({}), ["CVE-2026-2", "CVE-2026-9", "CVE-2026-1", "CVE-2026-3"], "priority: KEV+alert, KEV, then EPSS");
assert.equal(DEFAULT_FILTER.sort, "recent", "newest first by default");
assert.deepEqual(f({ sort: "recent" }), ["CVE-2026-9", "CVE-2026-1", "CVE-2026-2", "CVE-2026-3"], "newest sortie first, then priority");
assert.deepEqual(f({ sort: "epss" }).slice(0, 2), ["CVE-2026-1", "CVE-2026-3"]);
assert.deepEqual(f({ vendors: ["MITEL"] }), ["CVE-2026-2", "CVE-2026-1"], "technology filter, any case");
assert.deepEqual(f({ watched: true }, ["microsoft"]), ["CVE-2026-3"], "watched technologies");
assert.deepEqual(f({ alerts: true }), ["CVE-2026-2"]);
assert.deepEqual(f({ kev: true }), ["CVE-2026-2", "CVE-2026-9"]);
assert.deepEqual(f({ days: 7 }).sort(), ["CVE-2026-1", "CVE-2026-2", "CVE-2026-9"]);
assert.deepEqual(f({ q: "openscape" }).sort(), ["CVE-2026-1", "CVE-2026-2"]);
assert.deepEqual(f({ q: "AVI-2" }), ["CVE-2026-3"]);
console.log("- filters (technology, watched, alerts, KEV, period, search) and sorts");

assert.deepEqual(vendorCounts(rows)[0], ["Mitel", 2]);
assert.equal(certfrRef("https://www.cert.cyber.gouv.fr/avis/CERTFR-2026-AVI-1569/"), "CERTFR-2026-AVI-1569");
assert.equal(certfrRef("https://example.com/x"), null);
console.log("- technology counts, CERT-FR reference from a link");

assert.ok(sameVendor("Cisco", "Cisco Systems") && sameVendor("Fortinet Inc", "fortinet") && sameVendor("HP", "hp"));
assert.ok(!sameVendor("HP", "HPE") && !sameVendor("Mitel", "Microsoft") && !sameVendor("", "x"));
const fleet = [{ vendor: "Microsoft Corporation", model: "", osVersion: "", devices: 3, sites: ["acme/paris"] }, { vendor: "Barracuda", model: "", osVersion: "", devices: 1, sites: ["acme/lyon"] }];
assert.equal(fleetDevices(by["CVE-2026-3"], fleet), 3);
assert.deepEqual(filterRows(rows, { ...DEFAULT_FILTER, essential: false, days: null, fleet: true }, [], now, fleet).map((r) => r.cve), ["CVE-2026-9", "CVE-2026-3"]);
assert.deepEqual(filterRows(rows, { ...DEFAULT_FILTER, essential: false, days: null, sort: "priority" }, [], now, fleet).map((r) => r.cve), ["CVE-2026-9", "CVE-2026-2", "CVE-2026-1", "CVE-2026-3"], "fleet weighs most, but a 47-day-old CVE fades behind yesterday's");
const aged = (date) => ({ ...by["CVE-2026-2"], date });
assert.ok(priority(aged("2026-12-17"), [], now) > priority(aged("2026-11-20"), [], now), "same flags: the recent one first");
assert.ok(Math.abs(priority(aged("2026-12-11T12:00:00Z"), [], now) / priority(aged("2026-12-18T12:00:00Z"), [], now) - 0.5) < 1e-9, "halved in 7 days");
// Product and version: CVE-2026-1 and -2 come from Mitel OpenScape advisories without version text.
const mitel = (osVersion, model = "OpenScape") => [{ vendor: "Mitel", model, osVersion, devices: 2, sites: ["acme/paris"] }];
assert.equal(by["CVE-2026-1"].systems.length, 1);
assert.equal(fleetDevices(by["CVE-2026-1"], mitel("1.0")), 2, "version text unreadable: still counted (check)");
const fixed = cveRows([adv("CERTFR-2026-AVI-7", "avis", "2026-12-17", ["CVE-2026-7"], "Fortinet", "FortiOS")].map((a) => ({ ...a, systems: [{ vendor: "Fortinet", product: "FortiOS", description: "FortiOS versions 7.4.x antérieures à 7.4.5" }] })), [], [], now);
const fgt = (osVersion) => [{ vendor: "Fortinet", model: "FortiGate 100F", osVersion, devices: 4, sites: ["acme/paris"] }];
assert.equal(fleetDevices(fixed[0], fgt("7.4.3")), 4, "affected version");
assert.equal(fleetDevices(fixed[0], fgt("7.4.5")), 0, "patched version: not counted");
assert.equal(fleetDevices(fixed[0], fgt("")), 4, "no version: counted (check)");
assert.equal(concerns(fixed[0], { vendor: "Cisco", model: "", osVersion: "" }), null, "another vendor");
console.log("- inventory crossing: vendor names matched loosely, \"Mon parc\" filter");

const news = [
  { title: "Patch now: cve-2026-1234 exploited", link: "https://example.com/a", source: "Example News", date: "2026-12-18T08:00:00Z", text: "Patch now: cve-2026-1234 exploited, also CVE-2026-1234 again" },
  { title: "Older", link: "https://example.com/b", source: "Example News", date: "2026-12-01T08:00:00Z", text: "CVE-2026-1234 and CVE-2025-7777" },
];
const withNews = cveRows([...advisories, adv("CERTFR-2026-AVI-9", "avis", "2026-12-02", ["CVE-2026-1234"], "Ivanti", "EPMM")], kev, epss, now, news);
const n1 = withNews.find((r) => r.cve === "CVE-2026-1234");
assert.deepEqual(n1.news.map((n) => n.link), ["https://example.com/a", "https://example.com/b"], "each article once, newest first");
assert.equal(n1.date, "2026-12-18T08:00:00Z", "dated by its latest article");
assert.equal(n1.first, "2026-12-01T08:00:00Z", "sortie: its first article, before the advisory");
assert.equal(withNews.find((r) => r.cve === "CVE-2025-7777").news.length, 1, "news-only CVE listed");
assert.deepEqual(filterRows(withNews, { ...DEFAULT_FILTER, essential: false, days: null, news: true, sort: "news" }, [], now).map((r) => r.cve), ["CVE-2026-1234", "CVE-2025-7777"]);
assert.deepEqual(filterRows(withNews, { ...DEFAULT_FILTER, essential: false, days: null, q: "patch now" }, [], now).map((r) => r.cve), ["CVE-2026-1234"], "search in article titles");
console.log("- news: CVE ids found in the watch's articles, linked, filtered and sorted");

// NVD: real shape of CVE-2026-158251 (named vendor) and CVE-2026-51083 (author gave no vendor).
const pve = nvdCve({ id: "CVE-2026-158251", published: "2026-12-17T23:18:32.437", vulnStatus: "Received", descriptions: [{ lang: "en", value: "Proxmox VE  libpve-network-api-perl before 1.6.16" }], metrics: { cvssMetricV31: [{ cvssData: { baseScore: 9.1 } }], cvssMetricV40: [{ cvssData: { baseScore: 9.4 } }] }, affected: [{ affectedData: [{ vendor: "Proxmox Server Solutions GmbH", product: "libpve-network-api-perl", defaultStatus: "unaffected", versions: [{ version: "0", lessThan: "1.6.16", versionType: "custom", status: "affected" }] }] }] });
assert.deepEqual(pve, { cve: "CVE-2026-158251", published: "2026-12-17T23:18:32.437Z", summary: "Proxmox VE libpve-network-api-perl before 1.6.16", cvss: 9.4, systems: [{ vendor: "Proxmox Server Solutions GmbH", product: "libpve-network-api-perl", description: "", ranges: [{ lt: "1.6.16" }] }] });
const anon = nvdCve({ id: "CVE-2026-51083", published: "2026-12-16T00:00:00.000", descriptions: [{ lang: "en", value: "Incorrect access control in Proxmox Virtual Environment" }], affected: [{ affectedData: [{ vendor: "n/a", product: "n/a" }] }] });
assert.deepEqual([anon.systems, anon.cvss], [[], null]);
assert.equal(nvdCve({ id: "CVE-2026-1111", vulnStatus: "Rejected" }), null, "withdrawn CVE");
const vers = (...versions) => nvdRanges({ defaultStatus: "unaffected", versions: versions.map((v) => ({ status: "affected", ...v })) });
assert.deepEqual(vers({ version: ">= 1.0, < 1.2.3" }, { version: "7.4.0", lessThanOrEqual: "7.4.4" }, { version: "3.1" }), [{ ge: "1.0", lt: "1.2.3" }, { ge: "7.4.0", le: "7.4.4" }, { branch: "3.1" }]);
assert.equal(vers({ version: "1.0" }, { version: "all builds before May" }), undefined, "one unreadable version: none kept");
assert.equal(vers({ version: "0" }), undefined);
assert.equal(nvdRanges({ defaultStatus: "affected", versions: [{ status: "unaffected", version: "2.0" }] }), undefined, "affected by default: in doubt");
const nvdRows = cveRows(advisories, kev, epss, now, [], [pve, anon, { cve: "CVE-2026-2", published: "2026-12-09T00:00:00Z", summary: "x", cvss: 5, systems: [] }]);
assert.equal(nvdRows.length, 6, "listed without any CERT-FR, KEV or article; merged when known");
assert.equal(nvdRows.find((r) => r.cve === "CVE-2026-2").first, "2026-12-09T00:00:00Z", "sortie: NVD publication");
const g = (over, watch = [], fl = []) => filterRows(nvdRows, { ...DEFAULT_FILTER, essential: false, ...over }, watch, now, fl).map((r) => r.cve);
assert.deepEqual(g({ q: "proxmox" }), ["CVE-2026-158251", "CVE-2026-51083"], "search reads the description");
assert.deepEqual(g({ watched: true }, ["Proxmox Server Solutions GmbH"]), ["CVE-2026-158251", "CVE-2026-51083"], "no vendor given: named in the text");
assert.deepEqual(g({ fleet: true }, [], [{ vendor: "Proxmox", model: "Proxmox VE", osVersion: "9.1", devices: 1, sites: [] }]), ["CVE-2026-158251", "CVE-2026-51083"]);
assert.equal(g({ sort: "cvss" })[0], "CVE-2026-158251");
const forti = cveRows([], [], [], now, [], [{ ...pve, systems: [{ vendor: "Fortinet", product: "FortiOS", description: "", ranges: [{ ge: "7.4.0", le: "7.4.4" }] }] }])[0];
assert.deepEqual(["7.4.3", "7.4.5", ""].map((v) => concerns(forti, fgt(v)[0])), ["hit", "out", "check"], "NVD ranges crossed with the inventory");
console.log("- NVD: every CVE listed, vendors, versions, CVSS");

// "Essentiel", the default list.
const one = (cve, vendor, cvss) => ({ cve, published: "2026-12-17T00:00:00Z", summary: "x", cvss, systems: [{ vendor, product: "p", description: "" }] });
const mix = cveRows([], [{ cve: "CVE-2026-5005", vendor: "Obscure", product: "x", added: "2026-12-17", ransomware: false }], [], now, [{ title: "t", link: "l", source: "s", date: "2026-12-17T00:00:00Z", text: "CVE-2026-5006" }], [
  one("CVE-2026-5001", "Proxmox Server Solutions GmbH", 9.4), one("CVE-2026-5002", "Proxmox Server Solutions GmbH", 8.5), one("CVE-2026-5003", "Obscure", 10), one("CVE-2026-5004", "SAP_SE", null), one("CVE-2026-5007", "Linux", null),
  { ...one("CVE-2026-5008", "", 9.8), summary: "The Foo WordPress plugin before 2.0", systems: [] }, { ...one("CVE-2026-5009", "", null), summary: "A flaw in Cisco things", systems: [] }, one("CVE-2026-5006", "Obscure", 4)]);
const ess = (over = {}, fl = []) => filterRows(mix, { ...DEFAULT_FILTER, ...over }, KNOWN_TECHS, now, fl).map((r) => r.cve.slice(-1)).sort().join("");
assert.equal(ess(), "1456", "critical of known technologies, not scored yet, exploited, in the news");
assert.equal(ess({}, [{ vendor: "Proxmox", model: "", osVersion: "", devices: 1, sites: [] }]), "12456", "inventory: from 7");
assert.equal(ess({ q: "obscure" }), "356", "a search looks at everything");
assert.equal(ess({ essential: false, watched: true }), "12479", "Mes technos: every severity");
const asf = cveRows([], [], [], now, [], ["Apache HTTP Server", "Apache NimBLE"].map((product, i) => ({ ...one(`CVE-2026-600${i}`, "Apache Software Foundation", 9.8), systems: [{ vendor: "Apache Software Foundation", product, description: "" }] })));
assert.deepEqual(filterRows(asf, DEFAULT_FILTER, KNOWN_TECHS, now).map((r) => r.products[0]), ["Apache HTTP Server"], "a technology may be a product");
assert.ok(sameTech("Apache", "Apache Software Foundation") && sameTech("check point", "Checkpoint") && !sameTech("Xen", "XenForo") && !sameTech("Xen", "xen-orchestra"));
console.log("- Essentiel: short list by default, nothing hidden from a search");
console.log("check-vulns: ok");
