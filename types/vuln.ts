// Vulnerability data cached in the browser (lib/vulns.ts), from /api/vulns/* (lib/server/vulns.ts).

export interface Advisory {
  ref: string; // CERTFR-2026-AVI-1569
  kind: "avis" | "alerte";
  link: string;
  title: string;
  date: string | null; // first revision
  updated: string | null;
  cves: string[];
  risks: string[];
  systems: { vendor: string; product: string; description: string }[];
  fetchedAt: number;
}

export interface KevEntry {
  cve: string;
  vendor: string;
  product: string;
  added: string; // YYYY-MM-DD
  ransomware: boolean;
}

export interface EpssScore {
  cve: string;
  epss: number; // 0..1, probability of exploitation within 30 days
  percentile: number;
  fetchedAt: number;
}

/** A CVE of the NVD (NIST), whatever its vendor. */
export interface NvdCve {
  cve: string;
  published: string; // ISO, UTC
  summary: string; // English, as published
  cvss: number | null; // base score, 0..10
  systems: { vendor: string; product: string; description: string; ranges?: { all?: boolean; branch?: string; ge?: string; lt?: string; le?: string }[] }[];
}
