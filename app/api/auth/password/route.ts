import type { NextRequest } from "next/server";
import { guard, hashPassword, passwordProblem, revokeSessions, verifyPassword } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { db } from "@/lib/server/db";
import { body, fail, noContent, str } from "@/lib/server/http";

/** Allowed before anything else: required while the password is temporary. Other sessions end. */
export async function POST(req: NextRequest) {
  const p = await guard(req, { stage: "password" });
  if (p instanceof Response) return p;
  const b = await body(req);
  const current = str(b.current);
  const next = str(b.new);
  const refused = (reason: string) => audit(req, p.user, "auth.password_change", { target: `user:${p.user.username}`, outcome: "failed", details: { reason } });
  if (!verifyPassword(current, p.user.password_hash)) {
    refused("bad_current_password");
    return fail(401, "invalid_credentials", "current password is wrong");
  }
  if (passwordProblem(next, p.user.username)) {
    refused("weak_password");
    return fail(400, "weak_password", "password too weak", { min_length: 10 });
  }
  if (verifyPassword(next, p.user.password_hash)) {
    refused("same_password");
    return fail(400, "same_password", "choose a new password");
  }
  db().prepare("UPDATE user SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(hashPassword(next), p.user.id);
  revokeSessions(p.user.id, p.sessionId);
  audit(req, p.user, "auth.password_change", { target: `user:${p.user.username}`, details: { wasTemporary: !!p.user.must_change_password, otherSessionsClosed: true } });
  return noContent();
}
