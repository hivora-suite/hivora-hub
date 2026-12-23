import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getUser, guard, newRecoveryCodes, totpAccept } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { body, fail, str } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";

/** Enable TOTP after a first valid code; returns the recovery codes (shown once). */
export async function POST(req: NextRequest) {
  const p = await guard(req, { stage: "totp" });
  if (p instanceof Response) return p;
  if (p.user.totp_enabled || !p.user.totp_sealed) return fail(409, "no_enrollment", "no TOTP enrollment in progress");
  if (!totpAccept(p.user, str((await body(req)).code, 32))) {
    audit(req, p.user, "totp.enable", { target: `user:${p.user.username}`, outcome: "failed", details: { reason: "invalid_code" } });
    return fail(400, "invalid_code", "invalid TOTP code");
  }
  const codes = newRecoveryCodes(p.user.id);
  db().prepare("UPDATE user SET totp_enabled = 1 WHERE id = ?").run(p.user.id);
  audit(req, p.user, "totp.enable", { target: `user:${p.user.username}`, details: { recoveryCodes: codes.length } });
  return NextResponse.json({ recoveryCodes: codes, totpEnabled: !!getUser(p.user.id)?.totp_enabled });
}
