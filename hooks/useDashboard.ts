"use client";

import { create } from "zustand";
import { useEffect } from "react";
import { useRss } from "./useRss";
import { db } from "@/lib/db";

interface DashboardState {
  quickLinks: QuickLink[];
  /** Replaces the list and saves it (this browser's IndexedDB). */
  setQuickLinks: (links: QuickLink[]) => void;
  loadQuickLinks: () => Promise<void>;
}

export interface QuickLink {
  id: string;
  label: string;
  href: string;
  icon: string; // key of QUICK_LINK_ICONS (components/dashboard/QuickLinksWidget.tsx)
}

const DEFAULT_LINKS: QuickLink[] = [
  { id: "ql-orgs", label: "Organisations", href: "/organisations", icon: "network" },
  { id: "ql-veille", label: "Veille", href: "/veille", icon: "rss" },
];


export const useDashboard = create<DashboardState>((set) => ({
  quickLinks: DEFAULT_LINKS,

  setQuickLinks: (links) => {
    set({ quickLinks: links });
    db.prefs.put({ key: "quickLinks", value: links }).catch(() => {}); // storage unavailable: lasts for this page
  },

  loadQuickLinks: async () => {
    const saved = await db.prefs.get("quickLinks").catch(() => undefined);
    if (Array.isArray(saved?.value)) set({ quickLinks: saved.value as QuickLink[] });
  },

}));

export function useDashboardInit() {
  const { loadFromDb } = useRss();
  const loadQuickLinks = useDashboard((s) => s.loadQuickLinks);

  useEffect(() => {
    loadFromDb();
    loadQuickLinks();
  }, [loadFromDb, loadQuickLinks]);
}
