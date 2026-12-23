"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowRight, Check, ChevronDown, Loader2, Newspaper, Search, Server, ShieldAlert, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, Select } from "@/components/ui/input";
import { Table, TBody, TEmpty, THead, Td, Th, Tr } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { certfrRef, concerns, cveRows, filterRows, fleetDevices, sameTech, sameVendor, vendorCounts, type CveRow, type FleetVendor, type NewsItem, type Sort, type VulnFilter } from "@/lib/vulns/rows";
import { useRss } from "@/hooks/useRss";
import { useVulns } from "@/hooks/useVulns";

const PERIODS: [number | null, string][] = [
  [7, "7 jours"],
  [30, "30 jours"],
  [90, "90 jours"],
  [null, "Tout"],
];
const SORTS: [Sort, string][] = [
  ["priority", "Priorité"],
  ["recent", "Plus récentes"],
  ["news", "Dans l'actu"],
  ["cvss", "Score CVSS"],
  ["epss", "Score EPSS"],
];

/** Rows of the cache, before and after the shared filter. */
export function useVulnRows() {
  const { advisories, kev, epss, nvd, watch, fleet, filter } = useVulns();
  const articles = useRss((s) => s.articles);
  const feeds = useRss((s) => s.feeds);
  // The watch's articles (the 500 latest), CERT-FR advisories aside: they are the advisories themselves.
  const news = useMemo<NewsItem[]>(() => {
    const source = new Map(feeds.map((f) => [f.id, f.title]));
    return articles
      .filter((a) => !certfrRef(a.link))
      .map((a) => ({ title: a.title, link: a.link, source: source.get(a.feedId) ?? "", date: a.isoDate, text: `${a.title} ${a.contentSnippet ?? ""} ${a.content ?? ""}` }));
  }, [articles, feeds]);
  const all = useMemo(() => cveRows(advisories, kev, epss, Date.now(), news, nvd), [advisories, kev, epss, news, nvd]);
  // Technology counts within the period, so chips match what the list can show.
  const inPeriod = useMemo(() => filterRows(all, { ...filter, essential: false, q: "", vendors: [], watched: false, fleet: false, alerts: false, kev: false, news: false }, watch), [all, filter, watch]);
  const rows = useMemo(() => filterRows(all, filter, watch, Date.now(), fleet), [all, filter, watch, fleet]);
  return { all, inPeriod, rows, vendors: useMemo(() => vendorCounts(inPeriod), [inPeriod]) };
}

const Chip = ({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    title={title}
    className={cn("flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors", on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}
  >
    {children}
  </button>
);

/** Technologies (vendors) in a menu: search, tick to filter, star to watch. */
function TechMenu({ vendors, has, toggle, watched, toggleWatch, clear }: { vendors: [string, number][]; has: (v: string) => boolean; toggle: (v: string) => void; watched: (v: string) => boolean; toggleWatch: (v: string) => void; clear: () => void }) {
  const [q, setQ] = useState("");
  const picked = vendors.filter(([v]) => has(v)).length;
  const list = vendors.filter(([v]) => v.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn("flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors", picked ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>
        Technologies{picked ? ` (${picked})` : ""} <ChevronDown className="size-3" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-2">
        <Input autoFocus placeholder="Rechercher un éditeur…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-1 h-8 text-sm" aria-label="Rechercher un éditeur" />
        <div className="max-h-72 overflow-y-auto">
          {list.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Aucun éditeur.</p>}
          {list.map(([v, n]) => (
            <div key={v} className="flex items-center rounded-sm hover:bg-muted">
              <button type="button" role="menuitemcheckbox" aria-checked={has(v)} onClick={() => toggle(v)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm">
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-sm border", has(v) && "border-foreground bg-foreground text-background")}>{has(v) && <Check className="size-3" />}</span>
                <span className="truncate">{v}</span>
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">{n}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleWatch(v)}
                aria-label={watched(v) ? `Retirer ${v} de mes technos` : `Ajouter ${v} à mes technos`}
                title={watched(v) ? "Retirer de mes technos" : "Ajouter à mes technos"}
                className={cn("p-1.5", watched(v) ? "text-primary" : "text-muted-foreground/50 hover:text-foreground")}
              >
                <Star className={cn("size-3.5", watched(v) && "fill-current")} />
              </button>
            </div>
          ))}
        </div>
        {picked > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={clear}>Tout effacer</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Filter bar. `compact` (home page): sort, technologies and toggles; no search nor period. */
export function VulnFilters({ vendors, compact }: { vendors: [string, number][]; compact?: boolean }) {
  const { filter, setFilter, watch, toggleWatch, fleet } = useVulns();
  const has = (v: string) => filter.vendors.some((x) => x.toLowerCase() === v.toLowerCase());
  const watched = (v: string) => watch.some((x) => sameTech(x, v));
  const toggleVendor = (v: string) => setFilter({ essential: false, watched: false, fleet: false, device: null, vendors: has(v) ? filter.vendors.filter((x) => x.toLowerCase() !== v.toLowerCase()) : [...filter.vendors, v] });

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {!compact && (
          <>
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="CVE, éditeur, produit, CERTFR-…" value={filter.q} onChange={(e) => setFilter({ q: e.target.value })} className="pl-10" aria-label="Rechercher une faille" />
            </div>
            <Select className="w-auto" value={String(filter.days)} onChange={(e) => setFilter({ days: e.target.value === "null" ? null : Number(e.target.value) })} aria-label="Période">
              {PERIODS.map(([d, label]) => (
                <option key={label} value={String(d)}>
                  {label}
                </option>
              ))}
            </Select>
          </>
        )}
        <Select className="w-auto" value={filter.sort} onChange={(e) => setFilter({ sort: e.target.value as Sort })} aria-label="Tri">
          {SORTS.map(([s, label]) => (
            <option key={s} value={s}>
              Tri : {label}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Technologies">
        <Chip on={filter.essential} onClick={() => setFilter({ essential: true, vendors: [], watched: false, fleet: false, device: null })} title="Failles critiques (CVSS 9 et plus) de mes technos, graves (7 et plus) de mon parc, et toutes celles exploitées, en alerte CERT-FR ou dans l'actu">
          Essentiel
        </Chip>
        <Chip on={!filter.essential && !filter.vendors.length && !filter.watched && !filter.fleet && !filter.device} onClick={() => setFilter({ vendors: [], essential: false, watched: false, fleet: false, device: null })}>
          Tout
        </Chip>
        <Chip on={filter.watched} onClick={() => setFilter({ essential: filter.watched, watched: !filter.watched, vendors: [], fleet: false, device: null })} title={watch.length ? watch.join(", ") : "Ajoutez des technologies avec l'étoile"}>
          <Star className="size-3" /> Mes technos{watch.length ? ` (${watch.length})` : ""}
        </Chip>
        {fleet.length > 0 && (
          <Chip on={filter.fleet} onClick={() => setFilter({ essential: filter.fleet, fleet: !filter.fleet, vendors: [], watched: false, device: null })} title={`Éditeurs de vos équipements : ${[...new Set(fleet.map((f) => f.vendor))].join(", ")} (selon produit et version quand ils sont renseignés)`}>
            <Server className="size-3" /> Mon parc
          </Chip>
        )}
        {filter.device && (
          <Chip on onClick={() => setFilter({ essential: true, device: null })} title="Retirer ce filtre">
            <Server className="size-3" /> {filter.device.name} ×
          </Chip>
        )}
        <TechMenu vendors={vendors} has={has} toggle={toggleVendor} watched={watched} toggleWatch={toggleWatch} clear={() => setFilter({ essential: true, vendors: [] })} />
        <span className="mx-1 h-4 w-px bg-foreground/15" aria-hidden />
        <Chip on={filter.kev} onClick={() => setFilter({ kev: !filter.kev })} title="Exploitées activement (catalogue CISA KEV)">
          Exploitées
        </Chip>
        <Chip on={filter.alerts} onClick={() => setFilter({ alerts: !filter.alerts })} title="Citées dans une alerte CERT-FR">
          Alertes CERT-FR
        </Chip>
        <Chip on={filter.news} onClick={() => setFilter({ news: !filter.news })} title="Citées dans les articles de vos flux (hors avis CERT-FR)">
          <Newspaper className="size-3" /> Dans l&apos;actu
        </Chip>
      </div>
    </div>
  );
}

/** The active filter in words ("mon parc, exploitées"). */
function describe(f: VulnFilter) {
  const scope = f.essential ? (f.q ? "toutes les failles" : "l'essentiel : critiques de mes technos, exploitées, en alerte ou dans l'actu") : f.device ? `l'équipement ${f.device.name}` : f.fleet ? "mon parc" : f.watched ? "mes technos" : f.vendors.length ? f.vendors.join(", ") : "tous les éditeurs";
  return [scope, f.kev && "exploitées", f.alerts && "alertes CERT-FR", f.news && "dans l'actu", f.q && `« ${f.q} »`].filter(Boolean).join(", ");
}

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(v >= 0.1 ? 0 : 1)} %`);
const day = (d: string) => (d ? format(new Date(d), "dd/MM/yyyy", { locale: fr }) : "—");

function Flags({ r, fleet }: { r: CveRow; fleet: FleetVendor[] }) {
  const n = fleetDevices(r, fleet);
  const where = fleet.filter((f) => ["hit", "check"].includes(concerns(r, f) ?? "out"));
  const hit = where.filter((f) => concerns(r, f) === "hit").reduce((k, f) => k + f.devices, 0);
  const sites = [...new Set(where.flatMap((f) => f.sites))].join(", ");
  return (
    <>
      {n > 0 && (
        <Badge
          className={hit ? "border-primary bg-primary/15 text-primary" : "border-primary/40 border-dashed text-muted-foreground"}
          title={`${hit ? `${hit} concerné${hit > 1 ? "s" : ""} (version dans la plage de l'avis)` : ""}${hit && n > hit ? ", " : ""}${n > hit ? `${n - hit} à vérifier (version ou produit incertain)` : ""} · Sites : ${sites}`}
        >
          <Server className="size-3" aria-hidden /> {hit ? `${hit} équip.` : `${n} à vérifier`}
        </Badge>
      )}
      {r.kev && <Badge className="border-danger/40 text-danger">Exploitée</Badge>}
      {r.kev?.ransomware && <Badge className="border-danger/40 text-danger">Rançongiciel</Badge>}
      {r.alert && <Badge className="border-warn/40 text-warn">Alerte CERT-FR</Badge>}
    </>
  );
}

const CveLink = ({ cve }: { cve: string }) => (
  <a href={`https://www.cve.org/CVERecord?id=${cve}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs font-medium hover:underline">
    {cve}
  </a>
);

const tech = (r: CveRow) => [...r.vendors.slice(0, 2), ...(r.vendors.length > 2 ? [`+${r.vendors.length - 2}`] : [])].join(", ");

/** The full list (Veille, "Failles" tab): filters, then the table, 200 rows at a time. */
export function VulnTable() {
  const { syncing, error, nvdSync, nvdError, nvd, fleet, filter } = useVulns();
  const { rows, vendors } = useVulnRows();
  const [limit, setLimit] = useState(200);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <VulnFilters vendors={vendors} />
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        {(syncing || nvdSync) && <Loader2 className="size-3 shrink-0 animate-spin" />}
        {nvdSync && <span className="shrink-0 tabular-nums">{nvdSync}</span>}
        <span>
          <strong className="font-medium text-foreground">{rows.length} CVE</strong> · {describe(filter)} · {filter.days ? `${filter.days} derniers jours` : "toute période"}. « Tout » affiche les {nvd.length.toLocaleString("fr-FR")} CVE du NVD, tous éditeurs. L&apos;étoile du menu Technologies choisit « Mes technos ».
        </span>
        {error && <span className="text-danger">· {error}</span>}
        {nvdError && <span className="text-danger">· {nvdError}</span>}
      </p>
      <Table frameClassName="min-h-0 flex-1">
        <THead className="sticky top-0 z-10 bg-muted">
          <Tr>
            <Th>CVE</Th>
            <Th>Technologies</Th>
            <Th>Risques</Th>
            <Th numeric title="Gravité de 0 à 10 (score de base, NVD)">CVSS</Th>
            <Th numeric title="Probabilité d'exploitation sous 30 jours (FIRST EPSS)">EPSS</Th>
            <Th>Sources</Th>
            <Th title="Première date connue : publication (NVD), avis CERT-FR, ajout CISA KEV ou article">Sortie</Th>
            <Th title="Publication, dernier avis, ajout KEV ou article">Dernière activité</Th>
          </Tr>
        </THead>
        <TBody>
          {rows.length === 0 && <TEmpty colSpan={8}>{syncing || nvdSync ? "Chargement des failles…" : "Aucune faille pour ces filtres."}</TEmpty>}
          {rows.slice(0, limit).map((r) => (
            <Tr key={r.cve}>
              <Td className="whitespace-nowrap">
                <CveLink cve={r.cve} />
                <div className="mt-1 flex flex-wrap gap-1">
                  <Flags r={r} fleet={fleet} />
                </div>
              </Td>
              <Td className="max-w-xs">
                <div className={cn("truncate", tech(r) ? "font-medium" : "text-muted-foreground")} title={tech(r) ? undefined : r.news[0]?.title}>
                  {tech(r) || r.news[0]?.title || (r.summary ? "Éditeur non précisé" : "—")}
                </div>
                <div className="truncate text-xs text-muted-foreground" title={r.products.join(", ")}>
                  {r.products.slice(0, 3).join(", ")}
                </div>
              </Td>
              <Td className="max-w-xs truncate text-xs text-muted-foreground" title={[r.risks.join(" · "), r.summary].filter(Boolean).join("\n")}>
                {r.risks.slice(0, 2).join(" · ") || r.summary || "—"}
              </Td>
              <Td numeric className={cn("whitespace-nowrap text-xs", (r.cvss ?? 0) >= 9 && "font-semibold text-danger")}>{r.cvss?.toFixed(1) ?? "—"}</Td>
              <Td numeric className={cn("whitespace-nowrap text-xs", (r.epss ?? 0) >= 0.1 && "font-semibold text-danger")}>
                {pct(r.epss)}
              </Td>
              <Td className="text-xs">
                {r.advisories.slice(0, 2).map((a) => (
                  <a key={a.ref} href={a.link} target="_blank" rel="noopener noreferrer" className="block whitespace-nowrap hover:underline" title={a.title}>
                    {a.ref}
                  </a>
                ))}
                {r.advisories.length > 2 && <span className="text-muted-foreground">+{r.advisories.length - 2}</span>}
                {r.summary && (
                  <a href={`https://nvd.nist.gov/vuln/detail/${r.cve}`} target="_blank" rel="noopener noreferrer" className="block text-muted-foreground hover:text-foreground hover:underline">
                    NVD
                  </a>
                )}
                {r.kev && !r.advisories.length && <span className="text-muted-foreground">CISA KEV</span>}
                {r.news.slice(0, 2).map((n) => (
                  <a key={n.link} href={n.link} target="_blank" rel="noopener noreferrer" className="flex max-w-[16rem] items-center gap-1 text-muted-foreground hover:text-foreground hover:underline" title={`${n.source} : ${n.title}`}>
                    <Newspaper className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">{n.source || n.title}</span>
                  </a>
                ))}
                {r.news.length > 2 && <span className="text-muted-foreground">+{r.news.length - 2} article{r.news.length > 3 ? "s" : ""}</span>}
              </Td>
              <Td className="whitespace-nowrap text-xs">{day(r.first)}</Td>
              <Td className="whitespace-nowrap text-xs text-muted-foreground">{day(r.date)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      {rows.length > limit && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setLimit(limit + 200)}>
            Afficher {Math.min(200, rows.length - limit)} de plus
          </Button>
        </div>
      )}
    </div>
  );
}

/** Home page: the most pressing CVEs for the current filter, filterable in place. */
export function VulnWidget() {
  const { syncing: busy, nvdSync, filter, fleet } = useVulns();
  const syncing = busy || !!nvdSync;
  const { rows, vendors } = useVulnRows();
  const exploited = rows.filter((r) => r.kev).length;
  const alerts = rows.filter((r) => r.alert).length;
  const period = PERIODS.find(([d]) => d === filter.days)?.[1].toLowerCase() ?? "";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="size-5 text-primary" aria-hidden /> Failles
          {syncing && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Mise à jour" />}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {rows.length} CVE{period && ` · ${period}`} · <span className={exploited ? "font-semibold text-danger" : ""}>{exploited} exploitée{exploited > 1 ? "s" : ""}</span> · {alerts} en alerte
        </p>
        <Link href="/veille#failles" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Toutes les failles <ArrowRight className="size-4" />
        </Link>
      </CardHeader>
      <CardContent className="grid gap-3">
        <VulnFilters vendors={vendors} compact />
        <ul className="divide-y divide-foreground/10">
          {rows.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">{syncing ? "Chargement des failles…" : "Aucune faille pour ces filtres."}</li>}
          {rows.slice(0, 6).map((r) => (
            <li key={r.cve} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <CveLink cve={r.cve} />
              <span className="min-w-0 flex-1 truncate">{tech(r) || r.advisories[0]?.title || r.summary || "—"}</span>
              <Flags r={r} fleet={fleet} />
              {r.news[0] && (
                <a href={r.news[0].link} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground" title={`${r.news.length} article${r.news.length > 1 ? "s" : ""} : ${r.news[0].source} : ${r.news[0].title}`}>
                  <Newspaper className="size-4" aria-label="Dans l'actu" />
                </a>
              )}
              <span className="text-xs tabular-nums text-muted-foreground" title="Sortie : première date connue">
                {day(r.first)}
              </span>
              <span className={cn("w-8 text-right text-xs tabular-nums", (r.cvss ?? 0) >= 9 ? "font-semibold text-danger" : "text-muted-foreground")} title="Score CVSS">
                {r.cvss?.toFixed(1) ?? "—"}
              </span>
              <span className={cn("w-14 text-right text-xs tabular-nums", (r.epss ?? 0) >= 0.1 ? "font-semibold text-danger" : "text-muted-foreground")} title="Score EPSS">
                {pct(r.epss)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
