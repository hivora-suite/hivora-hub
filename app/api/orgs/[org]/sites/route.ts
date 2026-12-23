import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { createSite, orgRow } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string }> };

export const POST = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "site.create", async (_p, trace) => {
    const { org } = await params;
    const b = await body(req);
    trace.target = `org:${org}`;
    trace.details = { name: typeof b.name === "string" ? b.name.slice(0, 100) : null };
    const site = createSite(db(), orgRow(db(), org).id, b);
    trace.target = `site:${org}/${site.slug}`;
    return NextResponse.json(site, { status: 201 });
  });
