"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Building2, Plus } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { EntityDialog, useCan } from "@/components/orgs/shared";
import { api } from "@/lib/api/client";
import { authMessage } from "@/hooks/useAuth";
import type { Org } from "@/types/org";

/** Organisations (NetBox-like tenants): each groups its sites. Admins create them. */
export default function OrganisationsPage() {
  const router = useRouter();
  const isAdmin = useCan("admin");
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => api<Org[]>("/orgs").then(setOrgs).catch((e) => setError(authMessage(e))), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="animate-enter space-y-6">
      <PageHeader
        title="Organisations"
        actions={
          isAdmin && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Nouvelle organisation
            </Button>
          )
        }
      />
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      {orgs?.length === 0 && <p className="py-16 text-center text-sm text-muted-foreground">Aucune organisation{isAdmin ? " : créez la première." : "."}</p>}
      <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {orgs?.map((o) => (
          <Link key={o.slug} href={`/organisations/${o.slug}`} className="group surface flex flex-col gap-3 rounded-xl border p-5 transition-colors hover:border-foreground/30">
            <div className="flex items-start justify-between gap-3">
              <Building2 className="size-5 text-primary" aria-hidden />
              <ArrowUpRight className="size-5 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden />
            </div>
            <h2 className="text-xl font-semibold">{o.name}</h2>
            {o.description && <p className="line-clamp-2 text-sm text-muted-foreground">{o.description}</p>}
            <p className="mt-auto text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">
              {o.sites} site{o.sites > 1 ? "s" : ""}
            </p>
          </Link>
        ))}
      </div>

      <EntityDialog
        open={creating}
        onOpenChange={setCreating}
        title="Nouvelle organisation"
        initial={{ name: "", description: "" }}
        submitLabel="Créer"
        onSubmit={async (f) => {
          setError("");
          try {
            const org = await api<Org>("/orgs", { method: "POST", body: f });
            router.push(`/organisations/${org.slug}`);
          } catch (e) {
            setError(authMessage(e));
            setCreating(false);
          }
        }}
      />
    </div>
  );
}
