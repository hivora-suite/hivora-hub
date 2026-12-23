import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { oidcEnabled, startLogin } from "@/lib/auth/oidc";
import { PUBLIC } from "@/lib/server/auth";

const COOKIE = { httpOnly: true, secure: PUBLIC, sameSite: "lax" as const, maxAge: 600, path: "/" };

export async function GET() {
  if (!oidcEnabled()) return NextResponse.json({ error: "OIDC non configuré" }, { status: 503 });
  try {
    const { url, ...checks } = await startLogin();
    (await cookies()).set("oidc_checks", JSON.stringify(checks), COOKIE);
    return NextResponse.redirect(url);
  } catch (error) {
    console.error("OIDC init error:", error);
    return NextResponse.json({ error: "Hivora Panel injoignable" }, { status: 502 });
  }
}
