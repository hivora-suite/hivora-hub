import { Dexie } from "dexie";
import type { Asset } from "@/types/asset";
import type { Feed, Article, RssRule } from "@/types/feed";
import type { Diagram, DiagramVersion } from "@/types/diagram";
import type { Advisory, EpssScore, NvdCve } from "@/types/vuln";

// The CERT-FR moved to cert.cyber.gouv.fr (the old host redirects): v3 rewrites saved feeds.
const CERT_HOST = "https://www.cert.cyber.gouv.fr";
const CERT_NEWS = `${CERT_HOST}/actualite/feed/`;

export class HivoraHubDB extends Dexie {
  feeds!: Dexie.Table<Feed, string>;
  articles!: Dexie.Table<Article, string>;
  rules!: Dexie.Table<RssRule, string>;
  assets!: Dexie.Table<Asset, string>;
  diagrams!: Dexie.Table<Diagram, string>;
  diagramVersions!: Dexie.Table<DiagramVersion, string>;
  prefs!: Dexie.Table<{ key: string; value: unknown }, string>;
  advisories!: Dexie.Table<Advisory, string>;
  epss!: Dexie.Table<EpssScore, string>;
  nvd!: Dexie.Table<NvdCve, string>;

  constructor() {
    super("HivoraHubDB");
    this.version(1).stores({
      feeds: "id, url, category, enabled, lastFetched",
      articles: "id, feedId, link, isoDate, read, starred, createdAt, *tags, *categories",
      rules: "id, enabled, createdAt",
      assets: "id, name, type, env, site, rack, *tags, *vlans, *ips, createdAt",
      diagrams: "id, name, version, updatedAt, createdAt",
      diagramVersions: "id, diagramId, version, createdAt",
      prefs: "key",
    });
    // v2: the CERT-FR "communiqués" feed is gone (its URL serves an HTML 404); "actualités" replaces it.
    // Also rebuilds the indexes of browsers created before the "link" index existed.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table("feeds")
          .where("url")
          .equals("https://www.cert.ssi.gouv.fr/communique/feed/")
          .modify({ url: CERT_NEWS, title: "CERT-FR Actualités", lastError: undefined })
      );

    // v3: vulnerability cache ("Failles": CERT-FR advisories, EPSS scores; the KEV list sits in prefs).
    this.version(3)
      .stores({ advisories: "ref, kind, date", epss: "cve, fetchedAt" })
      .upgrade((tx) =>
        tx
          .table("feeds")
          .toCollection()
          .modify((f: Feed) => {
            f.url = f.url.replace("://www.cert.ssi.gouv.fr/", "://www.cert.cyber.gouv.fr/");
          })
      );

    // v4: every CVE published lately (NVD).
    this.version(4).stores({ nvd: "cve, published" });

    // Hooks for updatedAt
    this.feeds.hook("creating", (_primKey, obj) => {
      obj.createdAt = obj.updatedAt = Date.now();
    });
    this.feeds.hook("updating", (_mods, _primKey, obj) => {
      obj.updatedAt = Date.now();
    });

    this.assets.hook("creating", (_primKey, obj) => {
      obj.createdAt = obj.updatedAt = Date.now();
    });
    this.assets.hook("updating", (_mods, _primKey, obj) => {
      obj.updatedAt = Date.now();
    });

    this.diagrams.hook("creating", (_primKey, obj) => {
      obj.createdAt = obj.updatedAt = Date.now();
      obj.version = 1;
    });
    this.diagrams.hook("updating", (_mods, _primKey, obj) => {
      obj.updatedAt = Date.now();
      if (typeof obj.version === "number") obj.version += 1;
    });
  }
}

export const db = new HivoraHubDB();

// Initialize default data
export async function initializeDb(): Promise<void> {
  // Seed once: an empty prefs table means a fresh browser profile.
  if ((await db.prefs.count()) > 0) return;

  // Default feeds (ANSSI, CERT-FR)
  const defaultFeeds: Feed[] = [
    {
      id: "feed-anssi-alerts",
      url: `${CERT_HOST}/alerte/feed/`,
      title: "CERT-FR Alertes",
      category: "alertes",
      enabled: true,
      fetchInterval: 30,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: "feed-anssi-avis",
      url: `${CERT_HOST}/avis/feed/`,
      title: "CERT-FR Avis",
      category: "vulnerabilites",
      enabled: true,
      fetchInterval: 60,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: "feed-anssi-comms",
      url: CERT_NEWS,
      title: "CERT-FR Actualités",
      category: "actu",
      enabled: true,
      fetchInterval: 120,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: "feed-thn",
      url: "https://feeds.feedburner.com/TheHackersNews",
      title: "The Hacker News",
      category: "actu",
      enabled: true,
      fetchInterval: 30,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  await db.feeds.bulkAdd(defaultFeeds);

  // Default categorization rules
  const defaultRules: RssRule[] = [
    {
      id: "rule-cve",
      name: "CVE / Vulnérabilités",
      match: "any",
      conditions: [
        { field: "title", operator: "regex", value: "CVE-\\d{4}-\\d+", caseSensitive: false },
        { field: "content", operator: "contains", value: "vulnerability", caseSensitive: false },
        { field: "title", operator: "contains", value: "exploit", caseSensitive: false },
      ],
      actions: [{ type: "tag", value: "cve" }, { type: "category", value: "vulnerabilites" }],
      enabled: true,
      createdAt: Date.now(),
    },
    {
      id: "rule-ransomware",
      name: "Ransomware / Malware",
      match: "any",
      conditions: [
        { field: "title", operator: "regex", value: "ransomware|malware|trojan", caseSensitive: false },
        { field: "content", operator: "contains", value: "ransomware", caseSensitive: false },
      ],
      actions: [{ type: "tag", value: "ransomware" }, { type: "category", value: "menaces" }, { type: "notify", value: "true" }],
      enabled: true,
      createdAt: Date.now(),
    },
    {
      id: "rule-apt",
      name: "APT / Attaques ciblées",
      match: "any",
      conditions: [
        { field: "title", operator: "regex", value: "APT\\d+|advanced persistent threat", caseSensitive: false },
        { field: "content", operator: "contains", value: "nation-state", caseSensitive: false },
      ],
      actions: [{ type: "tag", value: "apt" }, { type: "category", value: "menaces" }, { type: "notify", value: "true" }],
      enabled: true,
      createdAt: Date.now(),
    },
    {
      id: "rule-patch",
      name: "Correctifs / Patchs",
      match: "any",
      conditions: [
        { field: "title", operator: "regex", value: "patch|update|security update|hotfix", caseSensitive: false },
        { field: "title", operator: "contains", value: "Patch Tuesday", caseSensitive: false },
      ],
      actions: [{ type: "tag", value: "patch" }, { type: "category", value: "correctifs" }],
      enabled: true,
      createdAt: Date.now(),
    },
  ];

  await db.rules.bulkAdd(defaultRules);

  // Default preferences
  await db.prefs.bulkPut([
    { key: "theme", value: "system" },
    { key: "timezone", value: Intl.DateTimeFormat().resolvedOptions().timeZone },
    { key: "language", value: "fr" },
    { key: "rssFetchInterval", value: 30 },
    { key: "notificationsEnabled", value: true },
    { key: "compactMode", value: false },
  ]);
}
