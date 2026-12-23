"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { authMessage } from "@/hooks/useAuth";

/** Sealed mode: after each start the database stays encrypted until an admin types the passphrase. */
export default function UnlockPage() {
  const router = useRouter();
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/health/")
      .then((r) => r.json())
      .then((h) => !h.sealed && router.replace("/login/"))
      .catch(() => undefined);
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/unlock", { method: "POST", body: { passphrase } });
      router.replace("/login/");
    } catch (err) {
      setError(authMessage(err));
      setPassphrase("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-1 text-center">
        <LockKeyhole className="mx-auto size-6 text-primary" aria-hidden />
        <h1 className="text-xl font-semibold">Hub verrouillé</h1>
        <p className="text-sm text-muted-foreground">Les données sont chiffrées. Saisissez la phrase de passe de déverrouillage.</p>
      </div>
      {error && (
        <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="passphrase">Phrase de passe</Label>
        <Input id="passphrase" type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="off" required autoFocus />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Déverrouiller
      </Button>
    </form>
  );
}
