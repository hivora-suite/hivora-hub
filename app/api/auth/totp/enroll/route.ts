import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { guard, totpEnroll } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";

export async function POST(req: NextRequest) {
  const p = await guard(req, { stage: "totp" });
  if (p instanceof Response) return p;
  if (p.user.totp_enabled) return fail(409, "totp_enabled", "TOTP already enabled");
  const enrollment = totpEnroll(p.user);
  audit(req, p.user, "totp.enroll", { target: `user:${p.user.username}` });
  return NextResponse.json(enrollment);
}
