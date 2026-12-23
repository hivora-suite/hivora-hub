"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowUpRight } from "lucide-react";
import { QuickLinksWidget, RssFeedWidget } from "@/components/dashboard";
import { nameOf, useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api/client";
import type { Org } from "@/types/org";
import { useDashboardInit } from "@/hooks/useDashboard";
import { useVulnsInit } from "@/hooks/useVulns";
import { VulnWidget } from "@/components/vulns";
import { useTodayCount } from "@/hooks/useRss";

function greeting(hour: number) {
  return hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";
}

export default function HomePage() {
  useDashboardInit();
  useVulnsInit();
  const user = useAuth((s) => s.user);
  const today = useTodayCount();
  const now = new Date();
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  useEffect(() => {
    api<Org[]>("/orgs").then(setOrgs).catch(() => setOrgs(null)); // secondary figures: silent on error
  }, []);

  // Secondary figures, kept small: the first one is to act on, the only gold number on the page.
  const figures = [
    { href: "/veille", label: "Nouveaux aujourd'hui", value: today, accent: true },
    { href: "/organisations", label: "Organisations", value: orgs?.length ?? "–" },
    { href: "/organisations", label: "Sites", value: orgs?.reduce((n, o) => n + o.sites, 0) ?? "–" },
  ];

  return (
    <div className="animate-enter stagger space-y-12">
      <header className="pt-4">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          {format(now, "EEEE d MMMM yyyy", { locale: fr })} · Hivora Hub
        </p>
        <h1 className="mt-4 text-5xl font-semibold sm:text-6xl">
          {greeting(now.getHours())}, <span className="font-light text-muted-foreground">{user && nameOf(user)}</span>
          <span className="text-primary">.</span>
        </h1>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground">La veille du jour, les failles à traiter et vos sites.</p>

        <dl className="mt-8 grid border-y border-foreground/15 sm:grid-cols-3 sm:divide-x sm:divide-foreground/15">
          {figures.map(({ href, label, value, accent }) => (
            <Link key={label} href={href} className="group flex items-center justify-between gap-4 py-3 sm:px-5 sm:first:pl-0">
              <div className="flex items-baseline gap-3">
                <dd className={`text-2xl font-light tabular-nums ${accent ? "text-primary" : ""}`}>{value}</dd>
                <dt className="text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">{label}</dt>
              </div>
              <ArrowUpRight
                className="size-4 text-muted-foreground transition-transform duration-200 ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                aria-hidden
              />
            </Link>
          ))}
        </dl>
      </header>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-12">
          <VulnWidget />
        </div>
        <div className="lg:col-span-8">
          <RssFeedWidget />
        </div>
        <div className="space-y-8 lg:col-span-4">
          <QuickLinksWidget />
        </div>
      </div>
    </div>
  );
}
