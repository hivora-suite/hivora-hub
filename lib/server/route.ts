import type { NextRequest } from "next/server";
import { audit } from "./audit";
import { guard, type Principal, type Role } from "./auth";
import { fail } from "./http";
import { OrgError } from "./orgs.mjs";
import { UserError } from "./users";

/** What the route sets for its audit entry (the target, non-secret details). */
export type Trace = { target?: string; details?: Record<string, unknown> };

/** Route body run with at least `role`. With an `action`, traced (ok, or failed with the error
 *  code); reads pass none. Known errors (UserError, OrgError) become their API error. */
export async function traced(
  req: NextRequest,
  role: Role,
  action: string | null,
  run: (p: Principal, trace: Trace) => Promise<Response> | Response
): Promise<Response> {
  const p = await guard(req, { role });
  if (p instanceof Response) return p;
  const trace: Trace = {};
  try {
    const res = await run(p, trace);
    if (action) audit(req, p.user, action, trace);
    return res;
  } catch (e) {
    if (!(e instanceof UserError || e instanceof OrgError)) throw e;
    if (action) audit(req, p.user, action, { ...trace, outcome: "failed", details: { ...trace.details, reason: e.code } });
    return fail(e.status, e.code, e.message, e instanceof OrgError ? e.details : {});
  }
}
