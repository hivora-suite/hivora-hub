import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { login, me, startSession } from "@/lib/server/auth";
import { body, fail, str } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  const b = await body(req);
  const username = str(b.username, 64);
  const password = str(b.password);
  if (!username || !password) return fail(400, "invalid_credentials", "username and password required");
  const user = await login(req, username, password, str(b.totp_code, 32));
  if (user instanceof Response) return user;
  const { csrf } = await startSession(req, user);
  return NextResponse.json(me(user, csrf));
}
