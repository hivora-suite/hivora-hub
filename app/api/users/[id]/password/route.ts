import type { NextRequest } from "next/server";
import { body, noContent, str } from "@/lib/server/http";
import { resetPassword } from "@/lib/server/users";
import { admin, idOf, userTarget } from "../../admin";

/** A temporary password, to change at next login; the account's sessions end. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return admin(req, "user.password_reset", async (_p, trace) => {
    trace.target = userTarget(await idOf(params));
    await resetPassword(await idOf(params), str((await body(req)).temporary));
    return noContent();
  });
}
