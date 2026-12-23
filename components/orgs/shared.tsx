"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import type { SiteStatus } from "@/types/org";

const LEVEL = { viewer: 0, operator: 1, admin: 2 } as const;

/** Whether the signed-in account has at least `role` (the server checks again). */
export function useCan(role: keyof typeof LEVEL) {
  const user = useAuth((s) => s.user);
  return !!user && LEVEL[user.role] >= LEVEL[role];
}

export const SITE_STATUS: Record<SiteStatus, [string, string]> = {
  active: ["Actif", "border-ok/40 text-ok"],
  planned: ["Prévu", "border-warn/40 text-warn"],
  retired: ["Retiré", "text-muted-foreground"],
};

export const StatusBadge = ({ status }: { status: SiteStatus }) => <Badge className={SITE_STATUS[status][1]}>{SITE_STATUS[status][0]}</Badge>;

export type Fields = { name: string; description: string; address?: string; status?: SiteStatus };

/** Create or edit form of an organisation (no address/status) or a site (`site`). */
export function EntityDialog({
  open,
  onOpenChange,
  title,
  initial,
  site,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: Fields;
  site?: boolean;
  submitLabel: string;
  onSubmit: (fields: Fields) => Promise<void>;
}) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(initial); // reset on each opening only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(f);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} closeLabel="Fermer">
        <form onSubmit={submit} className="grid gap-3">
          <Label htmlFor="entity-name">Nom</Label>
          <Input id="entity-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} required autoFocus />
          {site && (
            <>
              <Label htmlFor="entity-status">Statut</Label>
              <Select id="entity-status" value={f.status ?? "active"} onChange={(e) => setF({ ...f, status: e.target.value as SiteStatus })}>
                {Object.entries(SITE_STATUS).map(([value, [label]]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <Label htmlFor="entity-address">Adresse</Label>
              <Input id="entity-address" value={f.address ?? ""} onChange={(e) => setF({ ...f, address: e.target.value })} maxLength={300} />
            </>
          )}
          <Label htmlFor="entity-description">Description</Label>
          <Textarea id="entity-description" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1000} />
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || !f.name.trim()} aria-busy={busy}>
              {submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
