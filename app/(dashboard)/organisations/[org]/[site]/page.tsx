"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Cable, ChevronLeft, Network, Pencil, Server, Trash2, Waypoints, Workflow, type LucideIcon } from "lucide-react";
import { useAsk } from "@/components/ask";
import { Button } from "@/components/ui/button";
import { EntityDialog, StatusBadge, useCan } from "@/components/orgs/shared";
import { SiteDiagram } from "@/components/orgs/SiteDiagram";
import { SiteDevices } from "@/components/orgs/SiteDevices";
import { SiteRacks } from "@/components/orgs/SiteRacks";
import { LegacyImport } from "@/components/orgs/LegacyImport";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { authMessage } from "@/hooks/useAuth";
import type { SiteDetail } from "@/types/org";

// The diagram first; the other tabs are filled by the next lots of PLAN.md (shown, not hidden).
const TABS: { id: string; label: string; icon: LucideIcon; lot?: string; what?: string }[] = [
  { id: "diagram", label: "Schéma", icon: Workflow },
  { id: "devices", label: "Équipements", icon: Server },
  { id: "racks", label: "Baies", icon: Waypoints },
  { id: "ipam", label: "IPAM", icon: Network, lot: "C", what: "Préfixes, VLAN et adresses IP du site : occupation et doublons." },
  { id: "cables", label: "Câbles", icon: Cable, lot: "D", what: "Les liaisons entre équipements, et le lien entre les formes du schéma et l'inventaire." },
];

/** A site, NetBox-like: its diagram first, then one tab per inventory. */
export default function SitePage() {
  const { org, site: slug } = useParams<{ org: string; site: string }>();
  const path = `/orgs/${org}/sites/${slug}`;
  const router = useRouter();
  const ask = useAsk();
  const isAdmin = useCan("admin");
  const canEdit = useCan("operator");
  const [site, setSite] = useState<SiteDetail | null>(null);
  const [tab, setTab] = useState("diagram");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0); // remounts the open tab after an import

  const load = useCallback(() => api<SiteDetail>(path).then(setSite).catch((e) => setError(authMessage(e))), [path]);
  useEffect(() => {
    load();
  }, [load]);

  const remove = async () => {
    if (!site || !(await ask({ title: `Supprimer le site ${site.name} ?`, description: "Son schéma et ses baies sont supprimés avec lui. Ses équipements doivent avoir été supprimés avant.", action: "Supprimer", danger: true }))) return;
    try {
      await api(path, { method: "DELETE" });
      router.push(`/organisations/${org}`);
    } catch (e) {
      setError(authMessage(e));
    }
  };

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="animate-enter page-fill gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-foreground/15 pb-4">
        <div className="min-w-0">
          <Link href={`/organisations/${org}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" /> {site?.org.name ?? "Organisation"}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold">{site?.name ?? "…"}</h1>
            {site && <StatusBadge status={site.status} />}
          </div>
          {site && (site.address || site.description) && (
            <p className="mt-1 max-w-3xl truncate text-sm text-muted-foreground">{[site.address, site.description].filter(Boolean).join(" · ")}</p>
          )}
        </div>
        <div className="flex gap-1">
          {canEdit && (
            <Button variant="ghost" size="icon" onClick={() => setEditing(true)} aria-label="Modifier le site" title="Modifier">
              <Pencil />
            </Button>
          )}
          {isAdmin && (
            <Button variant="ghost" size="icon" onClick={remove} aria-label="Supprimer le site" title="Supprimer" className="hover:text-danger">
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}

      {canEdit && (
        <LegacyImport
          path={path}
          onImported={(what) => {
            load();
            setTab(what);
            setReload((n) => n + 1);
          }}
        />
      )}

      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Vues du site">
        {TABS.map(({ id, label, icon: Icon, lot }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
              tab === id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
              lot && tab !== id && "opacity-70"
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
            {id === "devices" && site ? <span className="tabular-nums opacity-60">{site.devices}</span> : null}
            {id === "racks" && site ? <span className="tabular-nums opacity-60">{site.racks}</span> : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
        {tab === "diagram" ? (
          <SiteDiagram key={reload} path={path} title={site?.name ?? ""} canEdit={canEdit} />
        ) : tab === "devices" ? (
          <SiteDevices key={reload} path={path} canEdit={canEdit} onChange={load} />
        ) : tab === "racks" ? (
          <SiteRacks path={path} title={site ? `${site.org.name} · ${site.name}` : ""} canEdit={canEdit} onChange={load} />
        ) : (
          <div className="grid flex-1 place-items-center rounded-xl border border-dashed text-center">
            <div className="max-w-md space-y-2 p-6">
              <current.icon className="mx-auto size-8 text-muted-foreground" aria-hidden />
              <p className="font-medium">{current.label} : arrive au lot {current.lot}</p>
              <p className="text-sm text-muted-foreground">{current.what}</p>
            </div>
          </div>
        )}
      </div>

      {site && (
        <EntityDialog
          open={editing}
          onOpenChange={setEditing}
          title="Modifier le site"
          site
          initial={{ name: site.name, description: site.description, address: site.address, status: site.status }}
          submitLabel="Enregistrer"
          onSubmit={async (f) => {
            setError("");
            try {
              await api(path, { method: "PATCH", body: f });
              await load();
            } catch (e) {
              setError(authMessage(e));
            }
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
