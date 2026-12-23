import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { guard } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

const PAGE = 100; // RAM sobriety: one page at a time, keyset pagination on id

/** Admins read the trail, newest first, filtered by actor, action prefix, outcome, period. */
export async function GET(req: NextRequest) {
  const p = await guard(req, { role: "admin" });
  if (p instanceof Response) return p;
  const q = req.nextUrl.searchParams;
  const where: string[] = [];
  const args: (string | number)[] = [];
  const add = (sql: string, v: string | number) => (where.push(sql), args.push(v));
  if (q.get("before")) add("id < ?", Number(q.get("before")));
  if (q.get("actor")) add("actor = ?", q.get("actor")!.slice(0, 64));
  if (q.get("action")) add("action LIKE ? ESCAPE '\\'", q.get("action")!.slice(0, 64).replace(/[%_\\]/g, "\\$&") + "%");
  if (q.get("outcome")) add("outcome = ?", q.get("outcome")!.slice(0, 10));
  if (q.get("from")) add("at >= ?", Number(q.get("from")));
  if (q.get("to")) add("at < ?", Number(q.get("to")));
  const rows = db()
    .prepare(`SELECT id, at, actor, ip, user_agent, action, target, outcome, details FROM audit ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ${PAGE + 1}`)
    .all(...args) as { id: number; at: number; actor: string | null; ip: string | null; user_agent: string | null; action: string; target: string | null; outcome: string; details: string }[];
  const more = rows.length > PAGE;
  return NextResponse.json({
    entries: rows.slice(0, PAGE).map((r) => ({ id: r.id, at: r.at, actor: r.actor, ip: r.ip, userAgent: r.user_agent, action: r.action, target: r.target, outcome: r.outcome, details: JSON.parse(r.details) })),
    next: more ? rows[PAGE - 1].id : null,
  });
}
