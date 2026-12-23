// Audit trail: every connection, refusal and change, never a secret (lib/server/vault.mjs chains it).
import type { NextRequest } from "next/server";
import { db } from "./db";
import { appendAudit } from "./vault.mjs";

const PUBLIC = process.env.HIVORA_HUB_ACCESS === "public";

/** The socket address (set by scripts/client-ip.mjs, never by the client); behind the trusted
 *  proxy (public mode), the address it appended last to X-Forwarded-For. */
export function clientIp(req: NextRequest): string | null {
  if (PUBLIC) {
    const forwarded = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
    if (forwarded) return forwarded;
  }
  // Without the preload (next dev), the header would be the client's own word: no address then.
  return (process.env.HIVORA_HUB_CLIENT_IP === "1" && req.headers.get("x-hub-client-ip")) || null;
}

export interface AuditEntry {
  target?: string | null;
  outcome?: "ok" | "denied" | "failed";
  details?: Record<string, unknown>;
}

export function audit(
  req: NextRequest | null,
  actor: { id: number; username: string } | string | null,
  action: string,
  { target, outcome = "ok", details }: AuditEntry = {}
) {
  appendAudit(db(), {
    actorId: typeof actor === "object" && actor ? actor.id : null,
    actor: typeof actor === "string" ? actor : actor?.username ?? null,
    ip: req ? clientIp(req) : null,
    userAgent: req?.headers.get("user-agent"),
    action,
    target,
    outcome,
    details,
  });
}
