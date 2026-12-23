import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { cleanDisplayName, getUser, guard, me } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { body, fail } from "@/lib/server/http";

/** Each account sets its own display name (shown instead of the username; login stays the username). */
export async function PATCH(req: NextRequest) {
  const p = await guard(req);
  if (p instanceof Response) return p;
  const name = cleanDisplayName((await body(req)).displayName);
  if (name === undefined) return fail(400, "invalid_display_name", "1 to 64 printable characters");
  db().prepare("UPDATE user SET display_name = ? WHERE id = ?").run(name, p.user.id);
  audit(req, p.user, "auth.profile_update", { target: `user:${p.user.username}`, details: { displayName: { from: p.user.display_name, to: name } } });
  return NextResponse.json(me(getUser(p.user.id)!, p.csrf));
}
