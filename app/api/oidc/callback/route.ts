import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { finishLogin } from "@/lib/auth/oidc";
import { startSession } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

export async function GET(request: NextRequest) {
  const fail = (code: string, reason = code) => {
    audit(request, null, "auth.login", { outcome: "failed", details: { method: "oidc", reason } });
    return NextResponse.redirect(new URL(`/login/?error=${encodeURIComponent(code)}`, request.url));
  };
  const params = Object.fromEntries(request.nextUrl.searchParams);
  if (params.error) return fail("oidc_failed", `provider:${String(params.error).slice(0, 50)}`);

  const store = await cookies();
  const raw = store.get("oidc_checks")?.value;
  store.delete("oidc_checks");
  if (!raw) return fail("invalid_state");

  try {
    const user = await finishLogin(params, JSON.parse(raw));
    await startSession(request, user);
    audit(request, user, "auth.login", { target: `user:${user.username}`, details: { method: "oidc" } });
    return NextResponse.redirect(new URL("/oidc-callback/", request.url));
  } catch (error) {
    const code = error instanceof Error && error.message === "no_account" ? "no_account" : "oidc_failed";
    if (code === "oidc_failed") console.error("OIDC callback error:", error);
    return fail(code);
  }
}
