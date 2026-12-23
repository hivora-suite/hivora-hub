"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, FileText, Loader2, RefreshCw, Search, Star, Upload } from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, useMenu } from "@/components/ui/dropdown-menu";
import { useRss } from "@/hooks/useRss";
import { importOpml } from "@/lib/rss/fetch";
import { cn } from "@/lib/utils";
import type { Article } from "@/types/feed";

const CATEGORY_LABELS: Record<string, string> = {
  alertes: "Alertes",
  vulnerabilites: "Vulnérabilités",
  menaces: "Menaces",
  correctifs: "Correctifs",
  actu: "Actualité",
  imported: "Importés",
};
const categoryLabel = (cat: string) => CATEGORY_LABELS[cat] ?? cat.charAt(0).toUpperCase() + cat.slice(1);
const summaryOf = (a: Article) => a.contentSnippet?.trim() || a.content?.replace(/<[^>]*>/g, "").trim() || "";

type Filter = "all" | "starred" | `cat:${string}`;

/** Articles kept by the filter and the search, newest first, 50 at most (RAM sobriety). */
function useFilteredArticles(filter: Filter, query: string) {
  const articles = useRss((s) => s.articles);
  const q = query.trim().toLowerCase();
  return articles
    .filter((a) => {
      if (filter === "starred" && !a.starred) return false;
      if (filter.startsWith("cat:") && !a.categories.includes(filter.slice(4))) return false;
      return !q || a.title.toLowerCase().includes(q) || !!a.contentSnippet?.toLowerCase().includes(q);
    })
    .slice(0, 50);
}

function dayLabel(date: Date) {
  if (isToday(date)) return "Aujourd'hui";
  if (isYesterday(date)) return "Hier";
  return format(date, "EEEE d MMMM", { locale: fr });
}

/** Consecutive articles grouped under their day (the list is already sorted by date). */
function groupByDay(articles: Article[]) {
  const groups: { day: string; items: Article[] }[] = [];
  for (const a of articles) {
    const day = dayLabel(new Date(a.isoDate));
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1)!.items.push(a);
  }
  return groups;
}

function feedTitle(feedId: string) {
  return useRss.getState().feeds.find((f) => f.id === feedId)?.title ?? "Source inconnue";
}

/** Thin colour rule on the left of a row: red for alerts, honey for the rest. */
function CategoryRule({ article }: { article: Article }) {
  return <span aria-hidden className={cn("w-0.5 shrink-0 self-stretch rounded-full", article.categories.includes("alertes") ? "bg-danger" : "bg-primary/60")} />;
}

function DayHeading({ day }: { day: string }) {
  return <h3 className="pb-1 pt-4 text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground first:pt-0">{day}</h3>;
}

/** One article line: title (2 lines, greyed once read), "source · time". `title` replaces the plain title (e.g. a link). */
function ArticleRow({ article, title, selected }: { article: Article; title?: React.ReactNode; selected?: boolean }) {
  return (
    <div className={cn("flex gap-3 rounded-md px-2 py-2.5", selected && "bg-muted")}>
      <CategoryRule article={article} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <span className={cn("line-clamp-2 text-[0.95rem] font-medium leading-snug", article.read && "font-normal text-muted-foreground")}>
            {title ?? article.title}
          </span>
          {article.starred && <Star className="mt-0.5 size-3.5 shrink-0 fill-primary text-primary" aria-label="Favori" />}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {feedTitle(article.feedId)} · {format(new Date(article.isoDate), "HH:mm")}
        </p>
      </div>
    </div>
  );
}

/** Reading pane: the selected article's full summary and its actions. */
function ReadingPane({ article }: { article: Article }) {
  const toggleStar = useRss((s) => s.toggleStar);
  const date = new Date(article.isoDate);
  return (
    <article className="space-y-4">
      <h2 className="text-2xl font-semibold leading-tight">{article.title}</h2>
      <p className="text-sm text-muted-foreground">
        {feedTitle(article.feedId)} · {format(date, "EEEE d MMMM yyyy 'à' HH:mm", { locale: fr })}
        {article.author && ` · ${article.author}`}
      </p>
      {article.categories.length > 0 && (
        <p className="text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">{article.categories.map(categoryLabel).join(" · ")}</p>
      )}
      <p className="whitespace-pre-line leading-relaxed">{summaryOf(article) || "Pas de résumé disponible."}</p>
      <div className="flex flex-wrap items-center gap-2 border-t border-foreground/15 pt-4">
        <Button variant="ghost" size="sm" onClick={() => toggleStar(article.id)}>
          <Star className={cn("size-4", article.starred && "fill-primary text-primary")} />
          {article.starred ? "Retirer des favoris" : "Favori"}
        </Button>
        <Button asChild size="sm" className="ml-auto">
          <a href={article.link} target="_blank" rel="noopener noreferrer">
            Lire l&apos;article <ExternalLink className="size-4" />
          </a>
        </Button>
      </div>
    </article>
  );
}

/** Fetches the feeds once on the first visit (nothing stored yet). */
function useRssInit() {
  const { loadFromDb, fetchAll } = useRss();
  useEffect(() => {
    loadFromDb().then(() => {
      if (!useRss.getState().articles.length) fetchAll();
    });
  }, [loadFromDb, fetchAll]);
}

function OpmlImport() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Importer un OPML" title="Importer un OPML">
          <Upload className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-4">
        <OpmlForm />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function OpmlForm() {
  const loadFromDb = useRss((s) => s.loadFromDb);
  const { setOpen } = useMenu();
  const [text, setText] = useState("");
  const submit = async () => {
    if (!text.trim()) return;
    try {
      if ((await importOpml(text)).added) {
        setOpen(false);
        await loadFromDb();
      }
    } catch (error) {
      console.error("Import OPML failed:", error);
    }
  };
  return (
    <>
      <p className="mb-2 text-sm font-medium">Importer un fichier OPML</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Collez le contenu OPML ici..."
        className="mb-2 min-h-[150px] w-full rounded-md border p-2 font-mono text-sm"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Annuler</Button>
        <Button size="sm" onClick={submit}>Importer</Button>
      </div>
    </>
  );
}

function FeedErrors({ error }: { error: string }) {
  return (
    <div className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm" role="status">
      <p className="font-medium">Certains flux n&apos;ont pas pu être lus ou enregistrés :</p>
      <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
        {error.split("\n").filter(Boolean).slice(0, 6).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {/Dexie|IndexedDB|Schema|Upgrade|blocked|Base locale/i.test(error) && (
        <p className="mt-1 text-xs">Fermez les autres onglets du Hub puis rechargez la page.</p>
      )}
    </div>
  );
}

/** The Veille page: filters, list grouped by day on the left, reading pane on the right. */
export function RssReader() {
  useRssInit();
  const { feeds, isLoading, error, fetchAll, markRead } = useRss();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const articles = useFilteredArticles(filter, query);
  const selected = articles.find((a) => a.id === selectedId) ?? articles[0];

  const select = (a: Article) => {
    setSelectedId(a.id);
    markRead(a.id);
  };

  // ↑/↓ or j/k move through the list while it has the focus.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
    if (!step || !selected) return;
    e.preventDefault();
    const next = articles[articles.indexOf(selected) + step];
    if (next) {
      select(next);
      listRef.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };

  const filters: [Filter, string][] = [
    ["all", "Tout"],
    ["starred", "Favoris"],
    ...[...new Set(feeds.map((f) => f.category))].map((c): [Filter, string] => [`cat:${c}`, categoryLabel(c)]),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-foreground/15 pb-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtres">
          {filters.map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs transition-colors",
                filter === value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Rechercher..." value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
        </div>
        <Button variant="ghost" size="icon" onClick={fetchAll} disabled={isLoading} aria-label="Rafraîchir" title="Rafraîchir les flux">
          {isLoading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </Button>
        <OpmlImport />
      </div>

      {error && <FeedErrors error={error} />}

      {articles.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-muted-foreground">
          <FileText className="mb-2 size-12 opacity-50" />
          <p className="text-sm">{isLoading ? "Chargement..." : "Aucun article"}</p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ScrollArea ref={listRef} tabIndex={0} onKeyDown={onKeyDown} aria-label="Articles" className="h-full outline-none lg:pr-2">
            {groupByDay(articles).map(({ day, items }) => (
              <section key={day}>
                <DayHeading day={day} />
                {items.map((a) => (
                  <div key={a.id} data-id={a.id}>
                    <button type="button" onClick={() => select(a)} className="w-full text-left hover:bg-muted/60 rounded-md">
                      <ArticleRow article={a} selected={a.id === selected?.id} />
                    </button>
                    {/* Mobile: the reading pane opens under the selected row. */}
                    {a.id === selected?.id && (
                      <div className="border-b border-foreground/15 px-2 pb-4 pt-2 lg:hidden">
                        <ReadingPane article={a} />
                      </div>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </ScrollArea>
          <div className="hidden min-h-0 lg:block">
            <ScrollArea className="h-full border-l border-foreground/15 pl-6 pr-2">{selected && <ReadingPane article={selected} />}</ScrollArea>
          </div>
        </div>
      )}
    </div>
  );
}

/** Home page: the 8 latest articles, each title opens the article and marks it read. */
export function RssFeedWidget() {
  useRssInit();
  const markRead = useRss((s) => s.markRead);
  const isLoading = useRss((s) => s.isLoading);
  const articles = useFilteredArticles("all", "").slice(0, 8);

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle>Veille</CardTitle>
        <Link href="/veille" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Toute la veille <ArrowRight className="size-4" />
        </Link>
      </CardHeader>
      <CardContent>
        {articles.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{isLoading ? "Chargement..." : "Aucun article."}</p>
        ) : (
          groupByDay(articles).map(({ day, items }) => (
            <section key={day}>
              <DayHeading day={day} />
              {items.map((a) => (
                <ArticleRow
                  key={a.id}
                  article={a}
                  title={
                    <a href={a.link} target="_blank" rel="noopener noreferrer" onClick={() => markRead(a.id)} className="hover:underline">
                      {a.title}
                    </a>
                  }
                />
              ))}
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}
