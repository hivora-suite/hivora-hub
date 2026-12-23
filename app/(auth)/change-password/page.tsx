"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { authMessage, pendingStep, useAuth } from "@/hooks/useAuth";

/** Required while the password is temporary (initial admin, account created or reset by an admin). */
export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, refresh, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refresh().then((me) => !me && router.replace("/login/"));
  }, [refresh, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return setError("Les deux mots de passe ne correspondent pas.");
    setError("");
    setBusy(true);
    try {
      await api("/auth/password", { method: "POST", body: { current, new: next } });
      const me = await refresh();
      router.replace((me && pendingStep(me)) ?? "/");
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">Nouveau mot de passe</h1>
        <p className="text-sm text-muted-foreground">
          {user?.mustChangePassword ? "Ce mot de passe est temporaire : choisissez le vôtre pour continuer." : "Changez votre mot de passe."}
        </p>
      </div>
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="current">Mot de passe actuel</Label>
        <Input id="current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new">Nouveau mot de passe</Label>
        <Input id="new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={10} required />
        <p className="text-xs text-muted-foreground">10 caractères minimum, différent du nom d&apos;utilisateur et de « admin ».</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">Confirmer</Label>
        <Input id="confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Enregistrer
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={() => logout().then(() => router.replace("/login/"))}>
        Se déconnecter
      </Button>
    </form>
  );
}
