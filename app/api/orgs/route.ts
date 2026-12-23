import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { createOrg, listOrgs } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

export const GET = (req: NextRequest) => traced(req, "viewer", null, () => NextResponse.json(listOrgs(db())));

export const POST = (req: NextRequest) =>
  traced(req, "admin", "org.create", async (_p, trace) => {
    const b = await body(req);
    trace.details = { name: typeof b.name === "string" ? b.name.slice(0, 100) : null };
    const org = createOrg(db(), b);
    trace.target = `org:${org.slug}`;
    return NextResponse.json(org, { status: 201 });
  });
