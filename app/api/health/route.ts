import { NextResponse } from "next/server";
import { oidcEnabled } from "@/lib/auth/oidc";
import { SEALED, unlocked } from "@/lib/server/vault.mjs";

/** `sso`: the login page shows "Continuer avec Hivora Panel" only when OIDC is configured.
 *  `sealed`: the hub waits for its passphrase (the UI shows /unlock). Always 200: the container is up. */
export const GET = () => NextResponse.json({ status: "ok", sso: oidcEnabled(), sealed: SEALED && !unlocked() });
