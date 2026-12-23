// Checks the "Failles" logic (lib/vulns/rows.ts): node scripts/check-vulns.mjs
import assert from "node:assert/strict";
import { DEFAULT_FILTER, certfrRef, cveRows, concerns, filterRows, fleetDevices, priority, sameVendor, vendorCounts } from "../lib/vulns/rows.ts";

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

const f = (over, watch = []) => filterRows(rows, { ...DEFAULT_FILTER, days: null, sort: "priority", ...over }, watch, now).map((r) => r.cve);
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
assert.deepEqual(filterRows(rows, { ...DEFAULT_FILTER, days: null, fleet: true }, [], now, fleet).map((r) => r.cve), ["CVE-2026-9", "CVE-2026-3"]);
assert.deepEqual(filterRows(rows, { ...DEFAULT_FILTER, days: null, sort: "priority" }, [], now, fleet).map((r) => r.cve), ["CVE-2026-9", "CVE-2026-2", "CVE-2026-1", "CVE-2026-3"], "fleet weighs most, but a 47-day-old CVE fades behind yesterday's");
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
assert.deepEqual(filterRows(withNews, { ...DEFAULT_FILTER, days: null, news: true, sort: "news" }, [], now).map((r) => r.cve), ["CVE-2026-1234", "CVE-2025-7777"]);
assert.deepEqual(filterRows(withNews, { ...DEFAULT_FILTER, days: null, q: "patch now" }, [], now).map((r) => r.cve), ["CVE-2026-1234"], "search in article titles");
console.log("- news: CVE ids found in the watch's articles, linked, filtered and sorted");
console.log("check-vulns: ok");
