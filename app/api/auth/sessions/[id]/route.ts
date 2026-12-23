import type { NextRequest } from "next/server";
import { guard } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { fail, noContent } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const p = await guard(req);
  if (p instanceof Response) return p;
  const id = Number((await params).id);
  const { changes } = db().prepare("DELETE FROM session WHERE id = ? AND user_id = ?").run(id, p.user.id);
  if (changes) audit(req, p.user, "session.revoke", { target: `session:${id}` });
  return changes ? noContent() : fail(404, "not_found", "session not found");
}
