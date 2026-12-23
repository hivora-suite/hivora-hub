import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { guard } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { verifyAudit } from "@/lib/server/vault.mjs";

/** Recomputes the whole HMAC chain (streamed). The check itself is traced. */
export async function GET(req: NextRequest) {
  const p = await guard(req, { role: "admin" });
  if (p instanceof Response) return p;
  const result = verifyAudit(db());
  audit(req, p.user, "audit.verify", { outcome: result.ok ? "ok" : "failed", details: result });
  return NextResponse.json(result);
}
