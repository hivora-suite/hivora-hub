import type { NextRequest } from "next/server";
import { noContent } from "@/lib/server/http";
import { resetTotp } from "@/lib/server/users";
import { admin, idOf, userTarget } from "../../../admin";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return admin(req, "user.totp_reset", async (_p, trace) => {
    trace.target = userTarget(await idOf(params));
    resetTotp(await idOf(params));
    return noContent();
  });
}
