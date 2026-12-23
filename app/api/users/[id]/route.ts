import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { body } from "@/lib/server/http";
import { deleteUser, updateUser } from "@/lib/server/users";
import { noContent } from "@/lib/server/http";
import { admin, idOf, userTarget } from "../admin";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  return admin(req, "user.update", async (_p, trace) => {
    const b = await body(req);
    const change = {
      role: typeof b.role === "string" ? b.role : undefined,
      disabled: typeof b.disabled === "boolean" ? b.disabled : undefined,
    };
    trace.target = userTarget(await idOf(params));
    trace.details = change;
    const out = updateUser(await idOf(params), change);
    trace.target = `user:${out.username}`;
    return NextResponse.json(out);
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return admin(req, "user.delete", async (p, trace) => {
    trace.target = userTarget(await idOf(params));
    deleteUser(await idOf(params), p.user.id);
    return noContent();
  });
}
