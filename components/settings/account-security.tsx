"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Key, LogOut, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { authMessage, useAuth } from "@/hooks/useAuth";
import type { Me, SessionInfo } from "@/types/auth";

function Message({ text, ok }: { text: string; ok?: boolean }) {
  if (!text) return null;
  return (
    <p role={ok ? "status" : "alert"} className={`rounded-md border px-3 py-2 text-sm ${ok ? "border-ok/40 bg-ok/10" : "border-danger/40 bg-danger/10"}`}>
      {text}
    </p>
  );
}

/** Self-service: display name, password, two-factor authentication, open sessions. */
export function AccountSecurity() {
  const { user, refresh, setUser } = useAuth();
  const [name, setName] = useState(user?.displayName ?? "");
  const [nameMsg, setNameMsg] = useState({ text: "", ok: false });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwMsg, setPwMsg] = useState({ text: "", ok: false });
  const [totpPassword, setTotpPassword] = useState("");
  const [totpMsg, setTotpMsg] = useState("");
  const [sessions, setSessions] = useState<SessionInfo[]>([]);

  const loadSessions = useCallback(() => api<SessionInfo[]>("/auth/sessions").then(setSessions).catch(() => undefined), []);
  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return setPwMsg({ text: "Les deux mots de passe ne correspondent pas.", ok: false });
    try {
      await api("/auth/password", { method: "POST", body: { current: pw.current, new: pw.next } });
      setPw({ current: "", next: "", confirm: "" });
      setPwMsg({ text: "Mot de passe changé. Vos autres sessions ont été fermées.", ok: true });
      loadSessions();
    } catch (err) {
      setPwMsg({ text: authMessage(err), ok: false });
    }
  };

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const me = await api<Me>("/auth/profile", { method: "PATCH", body: { displayName: name } });
      setUser(me);
      setName(me.displayName ?? "");
      setNameMsg({ text: me.displayName ? "Nom enregistré." : "Nom retiré : votre identifiant sera affiché.", ok: true });
    } catch (err) {
      setNameMsg({ text: authMessage(err), ok: false });
    }
  };

  const disableTotp = async () => {
    try {
      await api("/auth/totp/disable", { method: "POST", body: { password: totpPassword } });
      setTotpPassword("");
      setTotpMsg("");
      refresh();
    } catch (err) {
      setTotpMsg(authMessage(err));
    }
  };

  const revoke = async (id: number) => {
    await api(`/auth/sessions/${id}`, { method: "DELETE" });
    loadSessions();
  };

  if (!user) return null;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Profil</CardTitle>
          <CardDescription>
            Le nom affiché dans le hub. Vous vous connectez toujours avec votre identifiant, <span className="font-mono">{user.username}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveName} className="space-y-4">
            <Message text={nameMsg.text} ok={nameMsg.ok} />
            <div className="space-y-2">
              <Label htmlFor="display-name">Nom affiché</Label>
              <Input id="display-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={user.username} maxLength={64} autoComplete="name" />
            </div>
            <Button type="submit" disabled={name.trim() === (user.displayName ?? "")}>
              <UserRound className="size-4" /> Enregistrer
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Double authentification (TOTP)</CardTitle>
          <CardDescription>
            {user.totpEnabled ? "Activée." : "Désactivée."} {user.totpRequired && "Obligatoire : ce hub est accessible depuis Internet."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!user.totpEnabled ? (
            <Button asChild>
              <Link href="/setup-totp/">
                <Shield className="size-4" /> Activer
              </Link>
            </Button>
          ) : (
            !user.totpRequired && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-2">
                  <Label htmlFor="totp-password">Mot de passe (pour confirmer)</Label>
                  <Input id="totp-password" type="password" value={totpPassword} onChange={(e) => setTotpPassword(e.target.value)} autoComplete="current-password" />
                </div>
                <Button variant="outline" onClick={disableTotp} disabled={!totpPassword}>
                  Désactiver
                </Button>
              </div>
            )
          )}
          <Message text={totpMsg} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mot de passe</CardTitle>
          <CardDescription>10 caractères minimum, différent du nom d&apos;utilisateur et de « admin ». Vos autres sessions seront fermées.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid max-w-sm gap-3">
            <Label htmlFor="pw-current">Mot de passe actuel</Label>
            <Input id="pw-current" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required />
            <Label htmlFor="pw-new">Nouveau mot de passe</Label>
            <Input id="pw-new" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" minLength={10} required />
            <Label htmlFor="pw-confirm">Confirmer</Label>
            <Input id="pw-confirm" type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required />
            <Button type="submit" className="w-fit">
              <Key className="size-4" /> Changer le mot de passe
            </Button>
            <Message text={pwMsg.text} ok={pwMsg.ok} />
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sessions ouvertes</CardTitle>
          <CardDescription>Fermées après 12 h d&apos;inactivité, et au plus tard après 30 jours.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
              <div className="min-w-0">
                <p className="truncate">{s.userAgent ?? "Navigateur inconnu"}</p>
                <p className="text-xs text-muted-foreground">
                  Ouverte le {new Date(s.createdAt).toLocaleString()} · vue le {new Date(s.lastSeenAt).toLocaleString()}
                </p>
              </div>
              {s.current ? (
                <span className="text-xs text-muted-foreground">Cette session</span>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => revoke(s.id)}>
                  <LogOut className="size-4" /> Fermer
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
