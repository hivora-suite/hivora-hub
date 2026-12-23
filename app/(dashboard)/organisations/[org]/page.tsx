"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { useAsk } from "@/components/ask";
import { Button } from "@/components/ui/button";
import { Table, TBody, TEmpty, THead, Td, Th, Tr } from "@/components/ui/table";
import { EntityDialog, StatusBadge, useCan, type Fields } from "@/components/orgs/shared";
import { api } from "@/lib/api/client";
import { authMessage } from "@/hooks/useAuth";
import type { OrgDetail, Site } from "@/types/org";

/** An organisation: key figures and its sites; a site opens on its diagram. */
export default function OrganisationPage() {
  const { org: slug } = useParams<{ org: string }>();
  const router = useRouter();
  const ask = useAsk();
  const isAdmin = useCan("admin");
  const canEdit = useCan("operator");
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"org" | "site" | null>(null);

  const load = useCallback(() => api<OrgDetail>(`/orgs/${slug}`).then(setOrg).catch((e) => setError(authMessage(e))), [slug]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError(authMessage(e));
    }
    setDialog(null);
  };

  const remove = async () => {
    if (!org || !(await ask({ title: `Supprimer l'organisation ${org.name} ?`, description: "Elle doit être vide : supprimez d'abord ses sites.", action: "Supprimer", danger: true }))) return;
    run(async () => {
      await api(`/orgs/${slug}`, { method: "DELETE" });
      router.push("/organisations");
    });
  };

  const sites = org?.sites ?? [];
  const figures = [
    ["Sites", sites.length],
    ["Actifs", sites.filter((s) => s.status === "active").length],
    ["Schémas", sites.filter((s) => s.hasDiagram).length],
    ["Équipements", sites.reduce((n, s) => n + s.devices, 0)],
  ] as const;

  return (
    <div className="animate-enter space-y-6">
      <Link href="/organisations" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Organisations
      </Link>
      <PageHeader
        title={org?.name ?? "…"}
        actions={
          <>
            {isAdmin && (
              <>
                <Button variant="ghost" size="icon" onClick={() => setDialog("org")} aria-label="Modifier l'organisation" title="Modifier">
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon" onClick={remove} aria-label="Supprimer l'organisation" title="Supprimer" className="hover:text-danger">
                  <Trash2 />
                </Button>
              </>
            )}
            {canEdit && (
              <Button onClick={() => setDialog("site")}>
                <Plus /> Nouveau site
              </Button>
            )}
          </>
        }
      />
      {org?.description && <p className="-mt-4 max-w-2xl text-muted-foreground">{org.description}</p>}
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}

      <dl className="grid grid-cols-2 sm:grid-cols-4 border-y border-foreground/15 divide-x divide-foreground/15">
        {figures.map(([label, value]) => (
          <div key={label} className="px-4 py-4 first:pl-0">
            <dd className="text-4xl font-light tabular-nums">{value}</dd>
            <dt className="mt-1 text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">{label}</dt>
          </div>
        ))}
      </dl>

      <Table>
        <THead>
          <Tr>
            <Th>Site</Th>
            <Th>Statut</Th>
            <Th>Adresse</Th>
            <Th>Schéma</Th>
            <Th numeric>Équipements</Th>
            <Th>Modifié</Th>
          </Tr>
        </THead>
        <TBody>
          {org && sites.length === 0 && <TEmpty colSpan={6}>Aucun site{canEdit ? " : créez le premier." : "."}</TEmpty>}
          {sites.map((s: Site) => (
            <Tr key={s.slug} className="cursor-pointer" onClick={() => router.push(`/organisations/${slug}/${s.slug}`)}>
              <Td>
                <Link href={`/organisations/${slug}/${s.slug}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                  {s.name}
                </Link>
                {s.description && <p className="max-w-md truncate text-xs text-muted-foreground">{s.description}</p>}
              </Td>
              <Td>
                <StatusBadge status={s.status} />
              </Td>
              <Td className="max-w-xs truncate text-muted-foreground">{s.address || "—"}</Td>
              <Td className="text-muted-foreground">{s.hasDiagram ? "Oui" : "—"}</Td>
              <Td numeric className="text-muted-foreground">{s.devices || "—"}</Td>
              <Td className="whitespace-nowrap text-xs text-muted-foreground">{format(s.updatedAt, "dd/MM/yyyy HH:mm", { locale: fr })}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>

      <EntityDialog
        open={dialog === "org"}
        onOpenChange={(o) => setDialog(o ? "org" : null)}
        title="Modifier l'organisation"
        initial={{ name: org?.name ?? "", description: org?.description ?? "" }}
        submitLabel="Enregistrer"
        onSubmit={(f) => run(() => api(`/orgs/${slug}`, { method: "PATCH", body: f }).then(load))}
      />
      <EntityDialog
        open={dialog === "site"}
        onOpenChange={(o) => setDialog(o ? "site" : null)}
        title="Nouveau site"
        site
        initial={{ name: "", description: "", address: "", status: "active" } satisfies Fields}
        submitLabel="Créer"
        onSubmit={(f) =>
          run(async () => {
            const site = await api<Site>(`/orgs/${slug}/sites`, { method: "POST", body: f });
            router.push(`/organisations/${slug}/${site.slug}`);
          })
        }
      />
    </div>
  );
}
