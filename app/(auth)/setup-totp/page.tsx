"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { QRCodeComponent } from "@/components/qr-code";
import { api } from "@/lib/api/client";
import { authMessage, pendingStep, useAuth } from "@/hooks/useAuth";

/** Two-factor setup: mandatory on a public hub, optional otherwise (from Settings). */
export default function SetupTotpPage() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [enrollment, setEnrollment] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refresh().then(async (me) => {
      if (!me) return router.replace("/login/");
      if (me.mustChangePassword) return router.replace("/change-password/");
      if (me.totpEnabled) return router.replace("/");
      try {
        setEnrollment(await api("/auth/totp/enroll", { method: "POST" }));
      } catch (e) {
        setError(authMessage(e));
      }
    });
  }, [refresh, router]);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { recoveryCodes } = await api<{ recoveryCodes: string[] }>("/auth/totp/confirm", { method: "POST", body: { code } });
      setRecovery(recoveryCodes);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (recovery) {
    return (
      <div className="space-y-5">
        <h1 className="text-center text-xl font-semibold">Codes de secours</h1>
        <p className="text-sm text-muted-foreground">
          Chacun permet une connexion sans téléphone, une seule fois. Gardez-les en lieu sûr : ils ne seront plus affichés.
        </p>
        <ul className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 font-mono text-sm">
          {recovery.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <Button className="w-full" onClick={() => refresh().then((me) => router.replace((me && pendingStep(me)) ?? "/"))}>
          J&apos;ai noté mes codes
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={confirm} className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">Double authentification</h1>
        <p className="text-sm text-muted-foreground">
          {user?.totpRequired ? "Ce hub est accessible depuis Internet : la double authentification est obligatoire." : "Scannez le QR code avec votre application d'authentification."}
        </p>
      </div>
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      {enrollment ? (
        <>
          <div className="mx-auto w-fit rounded-lg border bg-white p-3" role="img" aria-label="QR code de configuration TOTP">
            <QRCodeComponent data={enrollment.uri} size={192} />
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Clé : <code className="font-mono">{enrollment.secret}</code>
          </p>
          <div className="space-y-2">
            <Label htmlFor="code">Code à 6 chiffres</Label>
            <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus className="text-center font-mono tracking-widest" />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Activer
          </Button>
        </>
      ) : (
        !error && <Loader2 className="mx-auto size-8 animate-spin text-muted-foreground" />
      )}
      {!user?.totpRequired && (
        <Button type="button" variant="ghost" className="w-full" onClick={() => router.replace("/settings/")}>
          Annuler
        </Button>
      )}
    </form>
  );
}
