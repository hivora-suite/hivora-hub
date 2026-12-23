import { Issuer, generators, type Client } from "openid-client";
import { db } from "@/lib/server/db";
import type { UserRow } from "@/lib/server/auth";

const appUrl = () => process.env.HIVORA_HUB_URL || "http://localhost:3000";
const redirectUri = () => process.env.HIVORA_PANEL_OIDC_REDIRECT_URI || `${appUrl()}/api/oidc/callback/`;
const SCOPES = "openid profile email groups";

export const oidcEnabled = () => !!(process.env.HIVORA_PANEL_OIDC_ISSUER && process.env.HIVORA_PANEL_OIDC_CLIENT_ID);

// Discovery is cached per process; init and callback may hit different requests.
let client: Promise<Client> | null = null;
function getClient(): Promise<Client> {
  client ??= Issuer.discover(process.env.HIVORA_PANEL_OIDC_ISSUER!).then(
    (issuer) =>
      new issuer.Client({
        client_id: process.env.HIVORA_PANEL_OIDC_CLIENT_ID!,
        client_secret: process.env.HIVORA_PANEL_OIDC_CLIENT_SECRET,
        redirect_uris: [redirectUri()],
        response_types: ["code"],
        token_endpoint_auth_method: process.env.HIVORA_PANEL_OIDC_CLIENT_SECRET ? "client_secret_basic" : "none",
      })
  );
  client.catch(() => (client = null)); // retry discovery next time
  return client;
}

export async function startLogin(): Promise<{ url: string; state: string; nonce: string; codeVerifier: string }> {
  const c = await getClient();
  const state = generators.state();
  const nonce = generators.nonce();
  const codeVerifier = generators.codeVerifier();
  const url = c.authorizationUrl({
    scope: SCOPES,
    state,
    nonce,
    code_challenge: generators.codeChallenge(codeVerifier),
    code_challenge_method: "S256",
  });
  return { url, state, nonce, codeVerifier };
}

/** Exchange the code, then find the hub account: linked by subject, else by an email the provider says it verified (then linked).
 *  Never creates an account: admins create them (Hivora Panel policy). Throws "no_account". */
export async function finishLogin(params: Record<string, string>, checks: { state: string; nonce: string; codeVerifier: string }): Promise<UserRow> {
  const c = await getClient();
  const tokenSet = await c.callback(redirectUri(), params, {
    state: checks.state,
    nonce: checks.nonce,
    code_verifier: checks.codeVerifier,
  });
  const claims = tokenSet.claims();
  const rows = db();
  let user = rows.prepare("SELECT * FROM user WHERE oidc_subject = ?").get(claims.sub) as UserRow | undefined;
  if (!user && claims.email && claims.email_verified === true) {
    user = rows.prepare("SELECT * FROM user WHERE email = ? AND oidc_subject IS NULL").get(claims.email) as UserRow | undefined;
    if (user) rows.prepare("UPDATE user SET oidc_subject = ? WHERE id = ?").run(claims.sub, user.id);
  }
  if (!user || user.disabled) throw new Error("no_account");
  return user;
}
