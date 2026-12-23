import type { NextRequest } from "next/server";
import { clearTotp, guard, PUBLIC, verifyPassword } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { body, fail, noContent, str } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  const p = await guard(req);
  if (p instanceof Response) return p;
  const target = `user:${p.user.username}`;
  if (!verifyPassword(str((await body(req)).password), p.user.password_hash)) {
    audit(req, p.user, "totp.disable", { target, outcome: "failed", details: { reason: "bad_password" } });
    return fail(401, "invalid_credentials", "password is wrong");
  }
  if (PUBLIC) {
    audit(req, p.user, "totp.disable", { target, outcome: "denied", details: { reason: "totp_mandatory" } });
    return fail(409, "totp_mandatory", "this hub is public: two-factor authentication is required");
  }
  clearTotp(p.user.id);
  audit(req, p.user, "totp.disable", { target });
  return noContent();
}
