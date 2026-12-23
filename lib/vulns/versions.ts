// Device ↔ CVE crossing by product and version: the version ranges written in CERT-FR advisories
// ("FortiOS versions 7.4.x antérieures à 7.4.5") read into ranges, a device's version compared to
// them. Rule: in doubt, "check", never "out" (a wrong "out" would hide a flaw).
// Pure (type imports only): scripts/check-vulns.mjs runs it.

export type Verdict = "hit" | "check" | "out";

/** A range of affected versions; every bound optional. `branch`: the version starts with it ("7.2" of "7.2.x"). */
export interface Range {
  all?: boolean;
  branch?: string;
  ge?: string;
  lt?: string;
  le?: string;
}

const parts = (v: string) => (v.match(/\d+/g) ?? []).map(Number);

/** First version of a text, suffix kept ("v7.4.3 build 2573" → "7.4.3", "21.4R3-S5"), or "". */
export const versionOf = (v: string) => /\d+(?:\.\d+)*(?:[A-Za-z][\w.-]*)?/.exec(v)?.[0] ?? "";

/** -1, 0, 1, numerically part by part ("7.4.10" > "7.4.9"); missing parts count as 0. */
export function cmpVersion(a: string, b: string) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const inBranch = (v: string, branch: string) => {
  const b = parts(branch);
  const x = parts(v);
  return b.every((n, i) => x[i] === n);
};

export function inRange(v: string, r: Range) {
  if (r.all) return true;
  if (r.branch && !inBranch(v, r.branch)) return false;
  if (r.ge && cmpVersion(v, r.ge) < 0) return false;
  if (r.lt && cmpVersion(v, r.lt) >= 0) return false;
  if (r.le && cmpVersion(v, r.le) > 0) return false;
  return true;
}

// A version as written: 7.4.5, 7.2.x, 17.9.4a, 10.2.9-h1, 21.4R3-S5 (cmpVersion compares all its numbers).
const V = String.raw`(\d+(?:\.(?:\d+|x))*(?:-?[A-Za-z][\w.-]*)?)`;
const BEFORE = String.raw`ant[ée]rieures?`;
const OR_EQ = String.raw`(\s+ou\s+[ée]gales?)?`;
const branchOf = (v: string) => (/x/i.test(v) ? v.replace(/\.x.*$/i, "") : v);
const PATTERNS: [RegExp, (m: RegExpExecArray) => Range][] = [
  // "versions 7.0.x postérieures ou égales à 7.0.5 et antérieures à 7.0.12"
  [new RegExp(String.raw`(?:versions?\s+)?(?:${V}\s+)?post[ée]rieures?\s+ou\s+[ée]gales?\s+[àa]\s+${V}\s+et\s+${BEFORE}${OR_EQ}\s+[àa]\s+${V}`, "gi"), (m) => ({ ...(m[1] && { branch: branchOf(m[1]) }), ge: m[2], [m[3] ? "le" : "lt"]: m[4] })],
  // "versions 7.4.x antérieures à 7.4.5", "7.2 antérieures ou égales à 7.2.9"
  [new RegExp(String.raw`(?:versions?\s+)?${V}\s+${BEFORE}${OR_EQ}\s+[àa]\s+${V}`, "gi"), (m) => ({ branch: branchOf(m[1]), [m[2] ? "le" : "lt"]: m[3] })],
  // "versions antérieures à 3.2.1"
  [new RegExp(String.raw`versions?\s+${BEFORE}${OR_EQ}\s+[àa]\s+${V}`, "gi"), (m) => ({ [m[1] ? "le" : "lt"]: m[2] })],
  // "versions 17.9.1 à 17.9.4"
  [new RegExp(String.raw`(?:versions?\s+)?${V}\s+[àa]\s+${V}`, "gi"), (m) => ({ ge: m[1], le: m[2] })],
  // "6.4 toutes versions" (a whole branch)
  [new RegExp(String.raw`${V}\s+toutes\s+(?:les\s+)?versions`, "gi"), (m) => ({ branch: branchOf(m[1]) })],
  // "toutes versions", "toutes les versions"
  [/toutes\s+(?:les\s+)?versions/gi, () => ({ all: true })],
  // "versions 7.0.x", "version 6.4" (a whole branch)
  [new RegExp(String.raw`versions?\s+${V}`, "gi"), (m) => ({ branch: branchOf(m[1]) })],
];

/** Ranges read from an advisory's product description; null when it cannot be read with confidence
 *  (no known wording, or a dotted version number left over that no wording explained). */
export function parseRanges(description: string): Range[] | null {
  if (memo.has(description)) return memo.get(description)!;
  if (memo.size >= 5000) memo.clear(); // bounded: a few thousand advisory lines at most
  const ranges = read(description);
  memo.set(description, ranges);
  return ranges;
}
const memo = new Map<string, Range[] | null>();

function read(description: string): Range[] | null {
  let rest = ` ${description} `;
  const ranges: Range[] = [];
  for (const [re, make] of PATTERNS) {
    rest = rest.replace(re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpExecArray;
      ranges.push(make(m));
      return " ";
    });
  }
  if (!ranges.length || /\d+\.\d+/.test(rest)) return null;
  return ranges;
}

/** Device models → the software named in advisories, for common vendors (lowercase, letters and digits only). */
const PRODUCTS: [RegExp, RegExp, string[]][] = [
  [/fortinet/, /fortigate|^fg/, ["fortios"]],
  [/fortinet/, /fortiweb/, ["fortiweb"]],
  [/fortinet/, /fortimail/, ["fortimail"]],
  [/fortinet/, /fortiswitch|^fs/, ["fortiswitch"]],
  [/fortinet/, /fortiap/, ["fortiap"]],
  [/cisco/, /catalyst|^c9\d|^c38|^isr|^asr1|^c8\d/, ["iosxe", "ios"]],
  [/cisco/, /nexus|^n\dk/, ["nxos"]],
  [/cisco/, /^asa|firepower|^fpr/, ["asa", "firepowerthreatdefense", "ftd", "adaptivesecurityappliance"]],
  [/paloalto/, /^pa\d|^vm\d|pa\d{3}/, ["panos"]],
  [/juniper/, /^ex\d|^srx|^mx\d|^qfx/, ["junos"]],
  [/mikrotik/, /./, ["routeros"]],
  [/sonicwall/, /^tz|^nsa|^nsv/, ["sonicos"]],
  [/checkpoint/, /./, ["gaia", "quantum"]],
  [/aruba|hpe/, /^cx|aruba/, ["arubaos", "arubaoscx"]],
];
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface Gear {
  vendor: string;
  model: string;
  osVersion: string;
}
export interface System {
  vendor: string;
  product: string;
  description: string;
  ranges?: Range[]; // already read (NVD); else from the description (CERT-FR)
}

/** Software names this device runs, from the table above; [] when unknown. */
const softwareOf = (g: Gear) => PRODUCTS.filter(([v, m]) => v.test(flat(g.vendor)) && m.test(flat(g.model))).flatMap(([, , names]) => names);

/** Whether an advisory's product is this device's: its model, or software the table gives it. */
function sameProduct(g: Gear, product: string) {
  const p = flat(product);
  if (p.length < 3) return false;
  const names = [flat(g.model), ...softwareOf(g)].filter((n) => n.length >= 3);
  return names.some((n) => p.includes(n) || n.includes(p));
}

/** The CVE for this device, from the affected systems of its advisories that are the device's vendor
 *  (`systems` already filtered by vendor): "hit" (its version is in a range), "out" (known product
 *  and version, outside every range) or "check" (anything uncertain). */
export function verdict(g: Gear, systems: System[]): Verdict {
  if (!systems.length) return "check"; // vendor named by KEV or an article only: no product, no version
  const known = softwareOf(g).length > 0;
  const mine = systems.filter((s) => sameProduct(g, s.product));
  if (!mine.length) return known ? "out" : "check"; // another product of the vendor (FortiWeb for a FortiGate)
  const v = versionOf(g.osVersion);
  if (!v) return "check";
  let readable = true;
  for (const s of mine) {
    const ranges = s.ranges ?? parseRanges(s.description);
    if (!ranges) readable = false;
    else if (ranges.some((r) => inRange(v, r))) return "hit";
  }
  return readable ? "out" : "check";
}
