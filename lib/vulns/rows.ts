// "Failles": one row per CVE, merged from CERT-FR advisories, CISA KEV and EPSS; filters,
// sorts and per-technology counts. Pure (type imports only): scripts/check-vulns.mjs runs it.
import type { Advisory, EpssScore, KevEntry } from "@/types/vuln";
import { verdict, type System } from "./versions.ts";

export interface CveRow {
  cve: string;
  vendors: string[];
  products: string[];
  risks: string[];
  advisories: Pick<Advisory, "ref" | "kind" | "link" | "title" | "date">[];
  date: string; // last activity: most recent of its advisories / KEV addition / articles (YYYY-MM-DD…)
  first: string; // "sortie": earliest of the same, the CVE's first known appearance
  alert: boolean; // named in a CERT-FR alert: exploited, act now
  kev: KevEntry | null;
  epss: number | null;
  systems: System[]; // affected products of its CERT-FR advisories (for all the advisory's CVEs), with their version text
  news: NewsRef[]; // watch articles naming the CVE (not the CERT-FR advisories themselves), newest first
}

/** An article of the RSS watch, as the "Failles" view needs it. */
export interface NewsItem {
  title: string;
  link: string;
  source: string; // feed title
  date: string; // ISO
  text: string; // title + summary + content, searched for CVE ids
}
export type NewsRef = Omit<NewsItem, "text">;

export type Sort = "priority" | "recent" | "news" | "epss";

export interface VulnFilter {
  q: string;
  vendors: string[]; // technologies (vendor names), any of
  watched: boolean; // only the watched technologies
  fleet: boolean; // only the vendors of the inventory (devices of the sites)
  alerts: boolean; // only CVEs named in a CERT-FR alert
  kev: boolean; // only CVEs known to be exploited (KEV)
  news: boolean; // only CVEs named in the watch's articles
  device: (Pick<FleetVendor, "vendor" | "model" | "osVersion"> & { name: string }) | null; // only CVEs concerning this device (hit or check)
  days: number | null; // published within the last N days
  sort: Sort;
}

export const DEFAULT_FILTER: VulnFilter = { q: "", vendors: [], watched: false, fleet: false, alerts: false, kev: false, news: false, device: null, days: 30, sort: "recent" };

/** KEV entries added within this many days appear even without a CERT-FR advisory. */
export const KEV_RECENT_DAYS = 90;

const DAY = 86_400_000;
const key = (vendor: string) => vendor.trim().toLowerCase();
const add = (list: string[], value: string) => {
  if (value && !list.some((v) => key(v) === key(value))) list.push(value);
};

const CVE_ID = /CVE-\d{4}-\d{4,7}/gi;

/** Keeps the earliest of the row's known dates (day precision). */
const seen = (r: CveRow, date: string) => {
  if (date && (!r.first || date.slice(0, 10) < r.first.slice(0, 10))) r.first = date;
};

export function cveRows(advisories: Advisory[], kev: KevEntry[], epss: EpssScore[], now = Date.now(), news: NewsItem[] = []): CveRow[] {
  const kevBy = new Map(kev.map((k) => [k.cve, k]));
  const epssBy = new Map(epss.map((e) => [e.cve, e.epss]));
  const rows = new Map<string, CveRow>();
  const row = (cve: string) => {
    let r = rows.get(cve);
    if (!r) {
      const k = kevBy.get(cve) ?? null;
      r = { cve, vendors: [], products: [], risks: [], advisories: [], date: k?.added ?? "", first: k?.added ?? "", alert: false, kev: k, epss: epssBy.get(cve) ?? null, systems: [], news: [] };
      if (k) {
        add(r.vendors, k.vendor);
        add(r.products, k.product);
      }
      rows.set(cve, r);
    }
    return r;
  };
  for (const a of advisories) {
    for (const cve of a.cves) {
      const r = row(cve);
      r.advisories.push({ ref: a.ref, kind: a.kind, link: a.link, title: a.title, date: a.date });
      r.alert ||= a.kind === "alerte";
      if (a.date && a.date > r.date) r.date = a.date;
      seen(r, a.date ?? "");
      // An advisory lists products for all its CVEs: each CVE inherits them (CERT-FR gives no finer mapping).
      for (const s of a.systems) {
        add(r.vendors, s.vendor);
        add(r.products, s.product);
        if (!r.systems.some((x) => x.vendor === s.vendor && x.product === s.product && x.description === s.description)) r.systems.push(s);
      }
      for (const risk of a.risks) add(r.risks, risk);
    }
  }
  const since = new Date(now - KEV_RECENT_DAYS * DAY).toISOString().slice(0, 10);
  for (const k of kev) if (k.added >= since) row(k.cve);
  // CVEs in the news, even without an advisory: the article dates them.
  for (const { text, ...ref } of [...news].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const cve of new Set(text.match(CVE_ID)?.map((c) => c.toUpperCase()))) {
      const r = row(cve);
      if (!r.news.some((n) => n.link === ref.link)) r.news.push(ref);
      if (ref.date.slice(0, 10) > r.date.slice(0, 10)) r.date = ref.date;
      seen(r, ref.date);
    }
  }
  return [...rows.values()];
}

/** Inventory devices per vendor, model and software version (GET /api/devices/vendors). */
export interface FleetVendor {
  vendor: string;
  model: string;
  osVersion: string;
  devices: number;
  sites: string[]; // org/site
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
/** "Cisco" and "Cisco Systems", "Fortinet Inc" and "Fortinet": same vendor (prefix, 3+ characters). */
export function sameVendor(a: string, b: string) {
  const [x, y] = [norm(a), norm(b)];
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
}

/** The CVE for these devices (same vendor, then product and version: lib/vulns/versions.ts); null: another vendor. */
export function concerns(r: CveRow, f: Pick<FleetVendor, "vendor" | "model" | "osVersion">) {
  if (!r.vendors.some((v) => sameVendor(v, f.vendor))) return null;
  return verdict(f, r.systems.filter((s) => sameVendor(s.vendor, f.vendor)));
}

/** Inventory devices the CVE concerns or may concern ("hit" or "check"; 0: none of the fleet). */
export const fleetDevices = (r: CveRow, fleet: FleetVendor[]) =>
  fleet.reduce((n, f) => {
    const c = concerns(r, f);
    return n + (c && c !== "out" ? f.devices : 0);
  }, 0);

/** Days for a priority to halve: yesterday's exploited CVE goes before last month's. */
export const PRIORITY_HALF_LIFE = 7;

/** Higher first: touches the fleet, exploited (KEV), CERT-FR alert, ransomware, in the news, then EPSS; halved every PRIORITY_HALF_LIFE days. */
export const priority = (r: CveRow, fleet: FleetVendor[] = [], now = Date.now()) =>
  ((fleetDevices(r, fleet) ? 32 : 0) + (r.kev ? 16 : 0) + (r.alert ? 8 : 0) + (r.kev?.ransomware ? 4 : 0) + (r.news.length ? 2 : 0) + (r.epss ?? 0)) *
  0.5 ** (Math.max(0, now - (Date.parse(r.date) || 0)) / DAY / PRIORITY_HALF_LIFE);

export function filterRows(rows: CveRow[], f: VulnFilter, watch: string[], now = Date.now(), fleet: FleetVendor[] = []): CveRow[] {
  const q = f.q.trim().toLowerCase();
  const wanted = new Set((f.watched ? watch : f.vendors).map(key));
  const since = f.days ? new Date(now - f.days * DAY).toISOString().slice(0, 10) : "";
  const scores = new Map(rows.map((r) => [r, priority(r, fleet, now)]));
  const prio = (r: CveRow) => scores.get(r) ?? 0;
  const out = rows.filter(
    (r) =>
      (!f.alerts || r.alert) &&
      (!f.kev || r.kev) &&
      (!f.news || r.news.length > 0) &&
      (!f.fleet || fleetDevices(r, fleet) > 0) &&
      (!f.device || ["hit", "check"].includes(concerns(r, f.device) ?? "out")) &&
      (!since || r.date >= since) &&
      (!wanted.size || r.vendors.some((v) => wanted.has(key(v)))) &&
      (!q || [r.cve, ...r.vendors, ...r.products, ...r.advisories.map((a) => a.ref), ...r.news.map((n) => n.title)].some((t) => t.toLowerCase().includes(q)))
  );
  const by: Record<Sort, (a: CveRow, b: CveRow) => number> = {
    priority: (a, b) => prio(b) - prio(a) || b.date.localeCompare(a.date),
    recent: (a, b) => b.first.slice(0, 10).localeCompare(a.first.slice(0, 10)) || prio(b) - prio(a),
    news: (a, b) => b.news.length - a.news.length || (b.news[0]?.date ?? "").localeCompare(a.news[0]?.date ?? "") || prio(b) - prio(a),
    epss: (a, b) => (b.epss ?? -1) - (a.epss ?? -1),
  };
  return out.sort(by[f.sort]);
}

/** Technologies (vendors) by number of CVEs, most touched first. */
export function vendorCounts(rows: CveRow[]): [string, number][] {
  const counts = new Map<string, [string, number]>();
  for (const r of rows) {
    for (const v of r.vendors) {
      const c = counts.get(key(v));
      if (c) c[1] += 1;
      else counts.set(key(v), [v, 1]);
    }
  }
  return [...counts.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** CERT-FR reference in an article link (…/avis/CERTFR-2026-AVI-1569/), if any. */
export const certfrRef = (link: string) => /\/(CERTFR-\d{4}-(?:AVI|ALE)-\d{1,5})\/?/.exec(link)?.[1] ?? null;
