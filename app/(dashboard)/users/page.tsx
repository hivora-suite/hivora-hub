"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, LogOut, Plus, ShieldOff, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Table, TBody, TEmpty, THead, Td, Th, Tr } from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { authMessage, useAuth } from "@/hooks/useAuth";
import type { HubUser, UserRole } from "@/types/auth";

const ROLES: { value: UserRole; label: string }[] = [
  { value: "viewer", label: "Lecture seule" },
  { value: "operator", label: "Opérateur" },
  { value: "admin", label: "Administrateur" },
];
const SELECT = "h-9 rounded-md border border-input bg-card px-2 text-sm";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // same as the server CLI: no 0/o, 1/l/i

/** 20 random characters in groups of 5, to hand over; the account changes it at first login. */
function temporaryPassword() {
  const bytes = crypto.getRandomValues(new Uint32Array(20));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("").match(/.{5}/g)!.join("-");
}

/** Accounts (admins only): Hivora Panel's Users page. No self-registration anywhere. */
export default function UsersPage() {
  const me = useAuth((s) => s.user);
  const [users, setUsers] = useState<HubUser[]>([]);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", role: "viewer" as UserRole, password: "" });
  const [handover, setHandover] = useState<{ username: string; password: string } | null>(null);

  const load = useCallback(() => api<HubUser[]>("/users").then(setUsers).catch((e) => setError(authMessage(e))), []);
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
    load();
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/users", { method: "POST", body: form });
      setHandover({ username: form.username.trim().toLowerCase(), password: form.password });
      setCreating(false);
      setForm({ username: "", email: "", role: "viewer", password: "" });
    });
  };

  const resetPassword = (u: HubUser) =>
    confirm(`Nouveau mot de passe temporaire pour ${u.username} ? Ses sessions seront fermées.`) &&
    run(async () => {
      const password = temporaryPassword();
      await api(`/users/${u.id}/password`, { method: "POST", body: { temporary: password } });
      setHandover({ username: u.username, password });
    });

  if (me?.role !== "admin") return <p className="text-muted-foreground">Page réservée aux administrateurs.</p>;

  return (
    <div className="animate-enter space-y-6">
      <PageHeader
        title="Utilisateurs"
        actions={
          <Button onClick={() => (setForm({ ...form, password: temporaryPassword() }), setCreating(true))}>
            <Plus className="size-4" /> Nouveau compte
          </Button>
        }
      />
      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm">
          {error}
        </p>
      )}

      <Table>
        <THead>
          <tr>
            <Th>Utilisateur</Th>
            <Th>Rôle</Th>
            <Th>État</Th>
            <Th>Dernière connexion</Th>
            <Th className="text-right">Actions</Th>
          </tr>
        </THead>
        <TBody>
          {users.length === 0 && <TEmpty colSpan={5}>Aucun compte.</TEmpty>}
          {users.map((u) => (
            <Tr key={u.id}>
              <Td>
                <p className="font-medium">{u.displayName ?? u.username}</p>
                {u.displayName && <p className="font-mono text-xs text-muted-foreground">{u.username}</p>}
                {u.email && <p className="text-xs text-muted-foreground">{u.email}</p>}
              </Td>
              <Td>
                <select
                  className={SELECT}
                  value={u.role}
                  aria-label={`Rôle de ${u.username}`}
                  onChange={(e) => run(() => api(`/users/${u.id}`, { method: "PATCH", body: { role: e.target.value } }))}
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </Td>
              <Td className="space-x-1">
                {u.disabled && <Badge variant="destructive">Désactivé</Badge>}
                {u.mustChangePassword && <Badge>Mot de passe temporaire</Badge>}
                {u.totpEnabled && <Badge variant="secondary">TOTP</Badge>}
                {u.sso && <Badge variant="secondary">SSO Panel</Badge>}
              </Td>
              <Td className="text-xs text-muted-foreground">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Jamais"}</Td>
              <Td className="whitespace-nowrap text-right">
                <Button variant="ghost" size="sm" onClick={() => run(() => api(`/users/${u.id}`, { method: "PATCH", body: { disabled: !u.disabled } }))}>
                  {u.disabled ? "Réactiver" : "Désactiver"}
                </Button>
                <Button variant="ghost" size="icon" title="Mot de passe temporaire" aria-label={`Réinitialiser le mot de passe de ${u.username}`} onClick={() => resetPassword(u)}>
                  <KeyRound className="size-4" />
                </Button>
                {u.totpEnabled && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Désactiver le TOTP (téléphone perdu)"
                    aria-label={`Réinitialiser le TOTP de ${u.username}`}
                    onClick={() => confirm(`Désactiver le TOTP de ${u.username} ? Ses sessions seront fermées.`) && run(() => api(`/users/${u.id}/totp/reset`, { method: "POST" }))}
                  >
                    <ShieldOff className="size-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" title="Fermer ses sessions" aria-label={`Fermer les sessions de ${u.username}`} onClick={() => run(() => api(`/users/${u.id}/sessions`, { method: "DELETE" }))}>
                  <LogOut className="size-4" />
                </Button>
                {u.id !== me.id && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Supprimer"
                    aria-label={`Supprimer ${u.username}`}
                    onClick={() => confirm(`Supprimer définitivement le compte ${u.username} ?`) && run(() => api(`/users/${u.id}`, { method: "DELETE" }))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title="Nouveau compte" description="Le mot de passe est temporaire : il devra être changé à la première connexion." closeLabel="Fermer">
          <form onSubmit={create} className="grid gap-3">
            <Label htmlFor="new-username">Nom d&apos;utilisateur</Label>
            <Input id="new-username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoCapitalize="none" required autoFocus />
            <Label htmlFor="new-email">Email (facultatif, pour le SSO Hivora Panel)</Label>
            <Input id="new-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Label htmlFor="new-role">Rôle</Label>
            <select id="new-role" className={SELECT} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <Label htmlFor="new-password">Mot de passe temporaire</Label>
            <div className="flex gap-2">
              <Input id="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="font-mono" minLength={10} required />
              <Button type="button" variant="outline" onClick={() => setForm({ ...form, password: temporaryPassword() })}>
                Générer
              </Button>
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Annuler
              </Button>
              <Button type="submit">Créer</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!handover} onOpenChange={(open) => !open && setHandover(null)}>
        <DialogContent title="Mot de passe temporaire" description="À transmettre à la personne : il ne sera plus affiché." closeLabel="Fermer">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border bg-muted/40 p-3 font-mono text-sm">
            <dt className="text-muted-foreground">Utilisateur</dt>
            <dd>{handover?.username}</dd>
            <dt className="text-muted-foreground">Mot de passe</dt>
            <dd className="select-all">{handover?.password}</dd>
          </dl>
          <Button onClick={() => setHandover(null)}>C&apos;est noté</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
