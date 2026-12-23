"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { RssReader } from "@/components/dashboard";
import { VulnTable } from "@/components/vulns";
import { useVulnsInit } from "@/hooks/useVulns";
import { cn } from "@/lib/utils";

const TABS = [
  ["articles", "Articles"],
  ["failles", "Failles"],
] as const;
type Tab = (typeof TABS)[number][0];

/** The watch, full page: articles (same reader as on the home page) and the CVE list (#failles). */
export default function VeillePage() {
  useVulnsInit();
  const [tab, setTab] = useState<Tab>("articles");
  useEffect(() => {
    const sync = () => setTab(location.hash === "#failles" ? "failles" : "articles");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const go = (t: Tab) => {
    history.replaceState(null, "", t === "failles" ? "#failles" : location.pathname);
    setTab(t);
  };

  return (
    <div className="animate-enter page-fill">
      <PageHeader title="Veille" />
      <div role="tablist" aria-label="Veille" className="mb-4 flex gap-1 border-b">
        {TABS.map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => go(t)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm transition-colors", tab === t ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "articles" ? <RssReader /> : <VulnTable />}
    </div>
  );
}
