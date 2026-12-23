import type { NextRequest } from "next/server";
import { endSession, guard } from "@/lib/server/auth";
import { noContent } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";

export async function POST(req: NextRequest) {
  const p = await guard(req, { stage: "password" });
  if (p instanceof Response) return p;
  audit(req, p.user, "auth.logout", { target: `session:${p.sessionId}` });
  await endSession(p.sessionId);
  return noContent();
}
