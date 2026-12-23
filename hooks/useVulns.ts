"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { api } from "@/lib/api/client";
import { db } from "@/lib/db";
import { DEFAULT_FILTER, certfrRef, cveRows, type FleetVendor, type VulnFilter } from "@/lib/vulns/rows";
import type { Advisory, EpssScore, KevEntry } from "@/types/vuln";
import { useRss } from "./useRss";

const DAY = 86_400_000;
const PARALLEL = 3; // CERT-FR advisories fetched at once

interface VulnState {
  advisories: Advisory[];
  kev: KevEntry[];
  epss: EpssScore[];
  watch: string[]; // watched technologies (vendor names)
  fleet: FleetVendor[]; // inventory devices per vendor (server)
  filter: VulnFilter; // shared by the home page and the Veille "Failles" tab
  touched: boolean; // the filter was changed by hand: no more automatic "Mon parc"
  syncing: boolean;
  error: string;
  setFilter: (f: Partial<VulnFilter>) => void;
  toggleWatch: (vendor: string) => void;
  load: () => Promise<void>;
  sync: (links: string[], mentioned?: string[]) => Promise<void>;
}

let running: Promise<void> | null = null;

export const useVulns = create<VulnState>((set, get) => ({
  advisories: [],
  kev: [],
  epss: [],
  watch: [],
  fleet: [],
  filter: DEFAULT_FILTER,
  touched: false,
  syncing: false,
  error: "",

  setFilter: (f) => set({ filter: { ...get().filter, ...f }, touched: true }),

  toggleWatch: (vendor) => {
    const k = vendor.toLowerCase();
    const watch = get().watch.some((v) => v.toLowerCase() === k) ? get().watch.filter((v) => v.toLowerCase() !== k) : [...get().watch, vendor];
    set({ watch });
    db.prefs.put({ key: "vuln.watch", value: watch }).catch(() => {});
  },

  load: async () => {
    const [advisories, epss, kev, watch] = await Promise.all([db.advisories.toArray(), db.epss.toArray(), db.prefs.get("vuln.kev"), db.prefs.get("vuln.watch")]);
    set({ advisories, epss, kev: (kev?.value as { list: KevEntry[] } | undefined)?.list ?? [], watch: (watch?.value as string[]) ?? [] });
    api<FleetVendor[]>("/devices/vendors")
      // With an inventory, the list starts on "Mon parc" until the filter is changed by hand.
      .then((fleet) => set({ fleet, ...(fleet.length && !get().touched && { filter: { ...get().filter, fleet: true } }) }))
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
}));

/** Loads the cache, then syncs once the watch's articles are known (pages showing "Failles"). */
export function useVulnsInit() {
  const load = useVulns((s) => s.load);
  const sync = useVulns((s) => s.sync);
  const articles = useRss((s) => s.articles);
  useEffect(() => {
    load();
  }, [load]);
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
