import type { NextRequest } from "next/server";
import { revokeSessions } from "@/lib/server/auth";
import { noContent } from "@/lib/server/http";
import { admin, idOf, userTarget } from "../../admin";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return admin(req, "user.sessions_revoke", async (p, trace) => {
    const id = await idOf(params);
    trace.target = userTarget(id);
    revokeSessions(id, id === p.user.id ? p.sessionId : undefined);
    return noContent();
  });
}
