import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { guard, me } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const p = await guard(req, { stage: "password" });
  return p instanceof Response ? p : NextResponse.json(me(p.user, p.csrf));
}
