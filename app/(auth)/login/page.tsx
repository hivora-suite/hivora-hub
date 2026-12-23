"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { ApiError } from "@/lib/api/client";
import { authMessage, pendingStep, useAuth } from "@/hooks/useAuth";

// No account creation here: an administrator creates accounts (Hivora Panel policy).
export default function LoginPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sso, setSso] = useState(false);

  useEffect(() => {
    fetch("/api/health/")
      .then((r) => r.json())
      .then((h) => (h.sealed ? location.assign("/unlock/") : setSso(!!h.sso)))
      .catch(() => undefined);
    const code = new URLSearchParams(location.search).get("error");
    if (code) setError(authMessage(new ApiError(401, code, code)));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const me = await login(username, password, needTotp ? totpCode : undefined);
      router.replace(pendingStep(me) ?? "/");
    } catch (err) {
      if (err instanceof ApiError && err.code === "totp_required") setNeedTotp(true);
      else setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <h1 className="text-center text-xl font-semibold">Connexion</h1>
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="username">Nom d&apos;utilisateur</Label>
        <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required autoFocus disabled={needTotp} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Mot de passe</Label>
        <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required disabled={needTotp} />
      </div>
      {needTotp && (
        <div className="space-y-2">
          <Label htmlFor="totp">Code à deux facteurs ou code de secours</Label>
          <Input id="totp" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} autoComplete="one-time-code" inputMode="numeric" required autoFocus className="text-center font-mono tracking-widest" />
        </div>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Se connecter
      </Button>
      {sso && (
        <>
          <Separator>ou</Separator>
          <Button type="button" variant="outline" className="w-full" onClick={() => location.assign("/api/oidc/init/")}>
            Continuer avec Hivora Panel
          </Button>
        </>
      )}
      <p className="text-center text-xs text-muted-foreground">Pas de compte ? Demandez-le à un administrateur du Hub.</p>
    </form>
  );
}
