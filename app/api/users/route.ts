import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { guard } from "@/lib/server/auth";
import { body, str } from "@/lib/server/http";
import { createUser, listUsers } from "@/lib/server/users";
import { admin } from "./admin";

export async function GET(req: NextRequest) {
  const p = await guard(req, { role: "admin" });
  return p instanceof Response ? p : NextResponse.json(listUsers());
}

export async function POST(req: NextRequest) {
  return admin(req, "user.create", async (_p, trace) => {
    const b = await body(req);
    trace.target = `user:${str(b.username, 64).trim().toLowerCase()}`;
    trace.details = { role: str(b.role, 16) };
    return NextResponse.json(await createUser(str(b.username, 64), str(b.role, 16), str(b.password), str(b.email, 254)), { status: 201 });
  });
}
