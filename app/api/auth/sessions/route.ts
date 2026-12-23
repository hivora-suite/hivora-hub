import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { guard } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

export async function GET(req: NextRequest) {
  const p = await guard(req);
  if (p instanceof Response) return p;
  const rows = db()
    .prepare("SELECT id, user_agent, created_at, last_seen_at FROM session WHERE user_id = ? ORDER BY id DESC")
    .all(p.user.id) as { id: number; user_agent: string | null; created_at: number; last_seen_at: number }[];
  return NextResponse.json(
    rows.map((s) => ({ id: s.id, userAgent: s.user_agent, createdAt: s.created_at, lastSeenAt: s.last_seen_at, current: s.id === p.sessionId }))
  );
}
