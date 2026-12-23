"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Database,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Network,
  Pencil,
  Plus,
  Rss,
  Server,
  Shield,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDashboard, type QuickLink } from "@/hooks/useDashboard";

export const QUICK_LINK_ICONS: Record<string, [LucideIcon, string]> = {
  link: [ExternalLink, "Lien"],
  globe: [Globe, "Site web"],
  dashboard: [LayoutDashboard, "Tableau de bord"],
  server: [Server, "Serveur"],
  database: [Database, "Inventaire"],
  network: [Network, "Réseau"],
  shield: [Shield, "Sécurité"],
  rss: [Rss, "Veille"],
  book: [BookOpen, "Documentation"],
  plus: [Plus, "Création"],
};

/** Internal path ("/organisations") or http(s) URL only: no javascript:, data:, protocol-relative "//". */
const isSafeHref = (href: string) => /^\/(?!\/)/.test(href) || /^https?:\/\/[^\s/]+/i.test(href);
const isExternal = (href: string) => /^https?:/i.test(href);
const host = (href: string) => {
  try {
    return new URL(href).host;
  } catch {
    return href;
  }
};

type Draft = Omit<QuickLink, "id"> & { id?: string };
const EMPTY: Draft = { label: "", href: "", icon: "link" };

export function QuickLinksWidget() {
  const links = useDashboard((s) => s.quickLinks);
  const save = useDashboard((s) => s.setQuickLinks);
  const [draft, setDraft] = useState<Draft | null>(null);
  const href = draft?.href.trim() ?? "";
  const invalid = href !== "" && !isSafeHref(href);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.label.trim() || !isSafeHref(href)) return;
    const link = { id: draft.id ?? `ql-${Date.now()}`, label: draft.label.trim(), href, icon: draft.icon };
    save(draft.id ? links.map((l) => (l.id === draft.id ? link : l)) : [...links, link]);
    setDraft(null);
  };

  const move = (i: number, by: number) => {
    const next = [...links];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    save(next);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle>Raccourcis</CardTitle>
        <Button variant="ghost" size="icon" onClick={() => setDraft(draft ? null : EMPTY)} aria-label="Ajouter un raccourci" title="Ajouter un raccourci">
          <Plus />
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3">
        {draft && (
          <form onSubmit={submit} className="grid gap-2 rounded-lg bg-muted/50 p-3">
            <Input autoFocus placeholder="Libellé" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} aria-label="Libellé" />
            <Input
              placeholder="/organisations ou https://…"
              value={draft.href}
              onChange={(e) => setDraft({ ...draft, href: e.target.value })}
              aria-label="Adresse"
              aria-invalid={invalid}
            />
            {invalid && <p className="text-xs text-danger">Un chemin interne (/…) ou une adresse http(s)://…</p>}
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Icône">
              {Object.entries(QUICK_LINK_ICONS).map(([key, [Icon, label]]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={draft.icon === key}
                  aria-label={label}
                  title={label}
                  onClick={() => setDraft({ ...draft, icon: key })}
                  className={cn(
                    "grid size-8 place-items-center rounded-md transition-colors",
                    draft.icon === key ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" disabled={!draft.label.trim() || !isSafeHref(href)}>
                {draft.id ? "Enregistrer" : "Ajouter"}
              </Button>
            </div>
          </form>
        )}

        {links.length === 0 && !draft && <p className="py-4 text-center text-sm text-muted-foreground">Aucun raccourci.</p>}
        <ul className="grid">
          {links.map((link, i) => {
            const Icon = QUICK_LINK_ICONS[link.icon]?.[0] ?? ExternalLink;
            const external = isExternal(link.href);
            const body = (
              <>
                <Icon className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                <span className="truncate">{link.label}</span>
                {external && <span className="truncate text-xs text-muted-foreground">{host(link.href)}</span>}
              </>
            );
            const cls = "flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 text-sm";
            return (
              <li key={link.id} className="group flex items-center gap-1 rounded-md hover:bg-muted/60">
                {external ? (
                  <a href={link.href} target="_blank" rel="noopener noreferrer" className={cls}>
                    {body}
                  </a>
                ) : (
                  <Link href={link.href} className={cls}>
                    {body}
                  </Link>
                )}
                {/* Shown on hover or keyboard focus. */}
                <div className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [&_button]:size-7">
                  <Button variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Monter ${link.label}`} title="Monter">
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === links.length - 1} aria-label={`Descendre ${link.label}`} title="Descendre">
                    <ArrowDown />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDraft(link)} aria-label={`Modifier ${link.label}`} title="Modifier">
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => save(links.filter((l) => l.id !== link.id))}
                    aria-label={`Supprimer ${link.label}`}
                    title="Supprimer"
                    className="hover:text-danger"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
