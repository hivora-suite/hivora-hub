// NVD records (NIST CVE API 2.0) trimmed to what "Failles" shows. Version ranges are kept only
// when every affected version of the product is readable; otherwise none ("à vérifier": lib/vulns/versions.ts).
// Pure (type imports only): scripts/check-vulns.mjs runs it.
import type { NvdCve } from "@/types/vuln";
import type { Range } from "./versions.ts";

type Json = Record<string, unknown>;
const list = (v: unknown) => (Array.isArray(v) ? (v as Json[]) : []);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const known = (v: string) => (/^(n\/?a|unknown|unspecified|-|\*)$/i.test(v) ? "" : v);

const VERSION = /^v?(\d+(?:\.\d+)*)$/i;
const MAX_SYSTEMS = 30;

/** ">= 1.0, < 1.2.3" (GitHub's way), "7.4.3" or "*"; null: not read. */
function written(v: string): Range | null {
  if (v === "*") return { all: true };
  const exact = VERSION.exec(v);
  if (exact) return exact[1] === "0" ? null : { branch: exact[1] };
  const r: Range = {};
  for (const part of v.split(",")) {
    const m = /^\s*(<=|<|>=|>|=)\s*v?(\d+(?:\.\d+)*)\s*$/i.exec(part);
    if (!m) return null;
    if (m[1] === "=") r.branch = m[2];
    else r[m[1] === "<" ? "lt" : m[1] === "<=" ? "le" : "ge"] = m[2]; // ">" read as ">=": in doubt, affected
  }
  return r;
}

/** Affected ranges of a product; undefined when any of them cannot be read with confidence. */
export function nvdRanges(product: Json): Range[] | undefined {
  const versions = list(product.versions);
  if (product.defaultStatus === "affected" || !versions.length || versions.length > 100) return undefined;
  const ranges: Range[] = [];
  for (const v of versions) {
    if (v.status === "unaffected") continue;
    if (v.status !== "affected" || v.versionType === "git" || v.changes) return undefined;
    const from = text(v.version, 100);
    const end = v.lessThan ?? v.lessThanOrEqual;
    if (end === undefined) {
      const r = written(from);
      if (!r) return undefined;
      ranges.push(r);
      continue;
    }
    const to = VERSION.exec(text(end, 100));
    const ge = VERSION.exec(from);
    if (!to || (!ge && known(from))) return undefined;
    ranges.push({ ...(ge && ge[1] !== "0" && { ge: ge[1] }), [v.lessThan !== undefined ? "lt" : "le"]: to[1] });
  }
  return ranges.length ? ranges : undefined;
}

/** Best CVSS base score: the newest version of the standard, its highest score. */
function cvss(metrics: Json): number | null {
  for (const k of ["cvssMetricV40", "cvssMetricV31", "cvssMetricV30", "cvssMetricV2"]) {
    const scores = list(metrics[k]).map((m) => Number((m.cvssData as Json | undefined)?.baseScore)).filter(Number.isFinite);
    if (scores.length) return Math.max(...scores);
  }
  return null;
}

/** One record; null when it has no usable id or was rejected. */
export function nvdCve(c: Json): NvdCve | null {
  const cve = text(c.id, 30);
  if (!/^CVE-\d{4}-\d{4,}$/.test(cve) || c.vulnStatus === "Rejected") return null;
  const systems: NvdCve["systems"] = [];
  const add = (s: NvdCve["systems"][number]) => {
    if (s.vendor && systems.length < MAX_SYSTEMS) systems.push(s);
  };
  for (const p of list(c.affected).flatMap((a) => list(a.affectedData))) {
    const ranges = nvdRanges(p);
    add({ vendor: known(text(p.vendor, 100)), product: known(text(p.product, 150)), description: "", ...(ranges && { ranges }) });
  }
  if (!systems.length) {
    // No vendor given by the CVE's author: those of NIST's analysis, once made (CPE names).
    const cpes = list(c.configurations).flatMap((x) => list(x.nodes)).flatMap((n) => list(n.cpeMatch)).filter((m) => m.vulnerable);
    const names = new Set(cpes.map((m) => text(m.criteria, 300).split(":").slice(3, 5).join(":")));
    for (const n of names) {
      const [vendor = "", product = ""] = n.replace(/\\/g, "").replace(/_/g, " ").split(":");
      add({ vendor: known(vendor), product: known(product), description: "" });
    }
  }
  const published = text(c.published, 40);
  return {
    cve,
    published: published && !/(Z|[+-]\d\d:?\d\d)$/.test(published) ? `${published}Z` : published, // NVD dates are UTC
    summary: text(list(c.descriptions).find((d) => d.lang === "en")?.value, 2000).replace(/\s+/g, " ").slice(0, 400),
    cvss: cvss((c.metrics as Json | undefined) ?? {}),
    systems,
  };
}
