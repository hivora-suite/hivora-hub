"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api/client";
import { db } from "@/lib/db";
import { DEFAULT_FILTER, KNOWN_TECHS, certfrRef, sameTech, cveRows, type FleetVendor, type VulnFilter } from "@/lib/vulns/rows";
import type { Advisory, EpssScore, KevEntry, NvdCve } from "@/types/vuln";
import { useRss } from "./useRss";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NVD_FIRST_DAYS = 30; // first sync; the cache then grows to NVD_KEEP_DAYS
const NVD_KEEP_DAYS = 90;
const PARALLEL = 3; // CERT-FR advisories fetched at once

interface VulnState {
  advisories: Advisory[];
  kev: KevEntry[];
  epss: EpssScore[];
  nvd: NvdCve[]; // every CVE published lately
  watch: string[]; // watched technologies (vendor names)
  fleet: FleetVendor[]; // inventory devices per vendor (server)
  filter: VulnFilter; // shared by the home page and the Veille "Failles" tab
  syncing: boolean;
  nvdSync: string; // progress of the NVD download, "" when idle
  nvdError: string;
  error: string;
  setFilter: (f: Partial<VulnFilter>) => void;
  toggleWatch: (vendor: string) => void;
  load: () => Promise<void>;
  sync: (links: string[], mentioned?: string[]) => Promise<void>;
  syncNvd: () => Promise<void>;
}

let running: Promise<void> | null = null;
let runningNvd: Promise<void> | null = null;

interface NvdPage {
  pages: number;
  cves: NvdCve[];
  rejected: string[];
}

/** A page of the NVD, tried three times (it often answers 503). */
async function nvdPage(query: Record<string, string>): Promise<NvdPage> {
  for (let left = 2; ; left--) {
    try {
      return await api<NvdPage>("/vulns/nvd", { query });
    } catch (e) {
      if (!left) throw e;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export const useVulns = create<VulnState>((set, get) => ({
  advisories: [],
  kev: [],
  epss: [],
  nvd: [],
  watch: [],
  fleet: [],
  filter: DEFAULT_FILTER,
  syncing: false,
  nvdSync: "",
  nvdError: "",
  error: "",

  setFilter: (f) => set({ filter: { ...get().filter, ...f } }),

  toggleWatch: (vendor) => {
    const others = get().watch.filter((v) => !sameTech(v, vendor));
    const watch = others.length < get().watch.length ? others : [...others, vendor];
    set({ watch });
    db.prefs.put({ key: "vuln.watch", value: watch }).catch(() => {});
  },

  load: async () => {
    const [advisories, epss, nvd, kev, watch] = await Promise.all([db.advisories.toArray(), db.epss.toArray(), db.nvd.toArray(), db.prefs.get("vuln.kev"), db.prefs.get("vuln.watch")]);
    // Starts with the known technologies (added once to the stars already set); then the user's list.
    let stars = (watch?.value as string[]) ?? [];
    if ((await db.prefs.get("vuln.techs"))?.value !== 2) {
      stars = stars.filter((w) => w !== "Apache"); // first list: the whole foundation, too much
      stars = [...stars, ...KNOWN_TECHS.filter((t) => !stars.some((w) => sameTech(w, t)))];
      await db.prefs.bulkPut([{ key: "vuln.watch", value: stars }, { key: "vuln.techs", value: 2 }]);
    }
    set({ advisories, epss, nvd, kev: (kev?.value as { list: KevEntry[] } | undefined)?.list ?? [], watch: stars });
    api<FleetVendor[]>("/devices/vendors")
      .then((fleet) => set({ fleet }))
      .catch(() => {}); // crossing only: the list works without it
  },

  /** Fills the cache from the CERT-FR articles of the watch (their links), then KEV and EPSS.
   *  Once at a time; each source refreshed at most daily (alerts too: they get revisions). */
  sync: (links, mentioned = []) =>
    (running ??= (async () => {
      set({ syncing: true, error: "" });
      const now = Date.now();
      const failed: string[] = [];
      try {
        const known = new Map((await db.advisories.toArray()).map((a) => [a.ref, a]));
        const refs = [...new Set(links.map(certfrRef).filter((r): r is string => !!r))].filter((ref) => {
          const a = known.get(ref);
          return !a || (a.kind === "alerte" && now - a.fetchedAt > DAY);
        });
        for (let i = 0; i < refs.length; i += PARALLEL) {
          await Promise.all(
            refs.slice(i, i + PARALLEL).map(async (ref) => {
              try {
                await db.advisories.put({ ...(await api<Omit<Advisory, "fetchedAt">>("/vulns/certfr", { query: { ref } })), fetchedAt: now });
              } catch {
                failed.push(ref);
              }
            })
          );
        }

        const kev = (await db.prefs.get("vuln.kev"))?.value as { list: KevEntry[]; fetchedAt: number } | undefined;
        if (!kev || now - kev.fetchedAt > DAY) {
          try {
            await db.prefs.put({ key: "vuln.kev", value: { list: await api<KevEntry[]>("/vulns/kev"), fetchedAt: now } });
          } catch {
            failed.push("CISA KEV");
          }
        }
        await get().load();

        const fresh = new Map((await db.epss.toArray()).map((e) => [e.cve, e.fetchedAt]));
        // EPSS for the CVEs of advisories and KEV, and those only mentioned in articles.
        const stale = [...new Set([...cveRows(get().advisories, get().kev, [], now).map((r) => r.cve), ...mentioned])]
          .filter((c) => now - (fresh.get(c) ?? 0) > DAY);
        for (let i = 0; i < stale.length; i += 100) {
          try {
            const scores = await api<Omit<EpssScore, "fetchedAt">[]>("/vulns/epss", { query: { cve: stale.slice(i, i + 100).join(",") } });
            await db.epss.bulkPut(scores.map((s) => ({ ...s, fetchedAt: now })));
          } catch {
            failed.push("EPSS");
            break;
          }
        }
        await get().load();
        if (failed.length) set({ error: `Sources injoignables : ${[...new Set(failed)].slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}` });
      } finally {
        set({ syncing: false });
        running = null;
      }
    })()),

  /** Every CVE of the NVD: those of the last 30 days at first (newest first), then at most hourly
   *  what was added or modified since. The cursor moves only once all the pages are saved. */
  syncNvd: () =>
    (runningNvd ??= (async () => {
      try {
        const now = Date.now();
        const last = (await db.prefs.get("vuln.nvd"))?.value as number | undefined;
        if (last && now - last < HOUR) return;
        set({ nvdSync: "NVD", nvdError: "" });
        const fresh = !last || now - last > NVD_FIRST_DAYS * DAY;
        const query = { by: fresh ? "pub" : "mod", start: new Date(fresh ? now - NVD_FIRST_DAYS * DAY : last - HOUR).toISOString(), end: new Date(now).toISOString() };
        const oldest = new Date(now - NVD_KEEP_DAYS * DAY).toISOString();
        const save = async (p: NvdPage) => {
          await db.nvd.bulkPut(p.cves.filter((c) => c.published >= oldest)); // an old CVE only modified is no news
          await db.nvd.bulkDelete(p.rejected);
        };
        const first = await nvdPage({ ...query, page: "0" });
        await save(first);
        for (let page = first.pages - 1; page > 0; page--) {
          set({ nvdSync: `NVD ${first.pages - page}/${first.pages}` });
          await save(await nvdPage({ ...query, page: String(page) }));
          if (page === first.pages - 1) set({ nvd: await db.nvd.toArray() }); // the newest, at once
        }
        await db.nvd.where("published").below(oldest).delete();
        await db.prefs.put({ key: "vuln.nvd", value: now });
        set({ nvd: await db.nvd.toArray() });

        // EPSS of all of them, once a day (a CVE of the day has no score yet).
        const scored = (await db.prefs.get("vuln.nvdEpss"))?.value as number | undefined;
        if (scored && now - scored < DAY) return;
        const ids = (await db.nvd.toCollection().primaryKeys()) as string[];
        const have = new Map((await db.epss.toArray()).map((e) => [e.cve, e.fetchedAt]));
        const stale = ids.filter((c) => now - (have.get(c) ?? 0) > DAY);
        for (let i = 0; i < stale.length; i += 100 * PARALLEL) {
          set({ nvdSync: `EPSS ${Math.round((100 * i) / stale.length)} %` });
          const batches = Array.from({ length: PARALLEL }, (_, k) => stale.slice(i + 100 * k, i + 100 * (k + 1))).filter((b) => b.length);
          const scores = (await Promise.all(batches.map((b) => api<Omit<EpssScore, "fetchedAt">[]>("/vulns/epss", { query: { cve: b.join(",") } })))).flat();
          await db.epss.bulkPut(scores.map((s) => ({ ...s, fetchedAt: now })));
        }
        await db.prefs.put({ key: "vuln.nvdEpss", value: now });
        set({ epss: await db.epss.toArray() });
      } catch (e) {
        set({ nvdError: `${get().nvdSync.startsWith("EPSS") ? "EPSS" : "NVD"} : mise à jour incomplète (${e instanceof Error ? e.message : "erreur"}), nouvel essai au prochain chargement` });
      } finally {
        set({ nvdSync: "" });
        runningNvd = null;
      }
    })()),
}));

/** Loads the cache, then syncs once the watch's articles are known (pages showing "Failles"). */
export function useVulnsInit() {
  const load = useVulns((s) => s.load);
  const sync = useVulns((s) => s.sync);
  const syncNvd = useVulns((s) => s.syncNvd);
  const articles = useRss((s) => s.articles);
  useEffect(() => {
    load();
    syncNvd(); // needs no article
    const t = setInterval(syncNvd, HOUR); // a page left open stays up to date
    return () => clearInterval(t);
  }, [load, syncNvd]);
  useEffect(() => {
    if (articles.length) {
      const text = articles.filter((a) => !certfrRef(a.link)).map((a) => `${a.title} ${a.contentSnippet ?? ""} ${a.content ?? ""}`).join(" ");
      sync(
        articles.map((a) => a.link),
        [...new Set(text.match(/CVE-\d{4}-\d{4,7}/gi)?.map((c) => c.toUpperCase()))].slice(0, 500)
      );
    }
  }, [articles.length, sync]); // eslint-disable-line react-hooks/exhaustive-deps -- on new articles only
}
