// Vulnerability sources, fetched by the server on the browser's behalf (CORS), each from its
// fixed host only, and trimmed to what the "Failles" view shows. Nothing is kept server-side:
// the browser caches the results (Dexie), like the RSS watch.
import { download } from "./outbound";

const CERTFR_HOSTS = ["www.cert.cyber.gouv.fr", "cert.cyber.gouv.fr"];
const REF = /^CERTFR-(\d{4})-(AVI|ALE)-(\d{1,5})$/;

export class SourceError extends Error {}

/** A CERT-FR advisory (avis) or alert (alerte) by reference: its CVEs, affected products, risks. */
export async function certfr(ref: string) {
  const m = REF.exec(ref);
  if (!m) throw new SourceError("invalid CERT-FR reference");
  const kind = m[2] === "ALE" ? "alerte" : "avis";
  const link = `https://www.cert.cyber.gouv.fr/${kind}/${ref}/`;
  const d = JSON.parse(await download(`${link}json/`, { maxBytes: 2 * 1024 * 1024, hosts: CERTFR_HOSTS }));
  const text = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 500) : []);
  return {
    ref,
    kind,
    link,
    title: text(d.title),
    date: text(list(d.revisions)[0]?.revision_date, 40) || null,
    updated: text(list(d.revisions).at(-1)?.revision_date, 40) || null,
    cves: [...new Set(list(d.cves).map((c) => text(c?.name, 30)).filter((c) => /^CVE-\d{4}-\d{4,}$/.test(c)))],
    risks: list(d.risks).map((r) => text(r?.description, 120)).filter(Boolean),
    systems: list(d.affected_systems).map((s) => ({
      vendor: text(s?.product?.vendor?.name, 100),
      product: text(s?.product?.name, 150),
      description: text(s?.description),
    })),
  };
}

/** CISA's Known Exploited Vulnerabilities catalogue, compacted (~2 MiB in, ~0.2 MiB out). */
export async function kev() {
  const d = JSON.parse(await download("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", { maxBytes: 8 * 1024 * 1024, hosts: ["www.cisa.gov"] }));
  return (Array.isArray(d.vulnerabilities) ? d.vulnerabilities : []).map((v: Record<string, string>) => ({
    cve: String(v.cveID ?? ""),
    vendor: String(v.vendorProject ?? "").slice(0, 100),
    product: String(v.product ?? "").slice(0, 150),
    added: String(v.dateAdded ?? ""),
    ransomware: v.knownRansomwareCampaignUse === "Known",
  }));
}

/** FIRST's EPSS scores (probability of exploitation within 30 days) for up to 100 CVEs. */
export async function epss(cves: string[]) {
  const ids = [...new Set(cves)].filter((c) => /^CVE-\d{4}-\d{4,}$/.test(c)).slice(0, 100);
  if (!ids.length) return [];
  const d = JSON.parse(await download(`https://api.first.org/data/v1/epss?cve=${ids.join(",")}`, { maxBytes: 1024 * 1024, hosts: ["api.first.org"] }));
  return (Array.isArray(d.data) ? d.data : []).map((e: Record<string, string>) => ({ cve: String(e.cve), epss: Number(e.epss), percentile: Number(e.percentile) }));
}
