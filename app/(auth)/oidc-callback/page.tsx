"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { pendingStep, useAuth } from "@/hooks/useAuth";

// The server callback (/api/oidc/callback) already set the session cookies;
// load the user into the store, then go home. Errors are redirected to /login.
export default function OidcCallbackPage() {
  const router = useRouter();
  const refresh = useAuth((s) => s.refresh);

  useEffect(() => {
    refresh().then((me) => router.replace(me ? (pendingStep(me) ?? "/") : "/login/"));
  }, [refresh, router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[300px] gap-4">
      <Loader2 className="size-12 animate-spin text-primary" />
      <p className="text-center">Redirection en cours...</p>
    </div>
  );
}
