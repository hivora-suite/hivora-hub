import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body, noContent } from "@/lib/server/http";
import { deleteSite, getSite, orgRow, updateSite } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string; site: string }> };

export const GET = (req: NextRequest, { params }: Ctx) =>
  traced(req, "viewer", null, async () => {
    const { org, site } = await params;
    const o = orgRow(db(), org);
    return NextResponse.json({ org: { slug: o.slug, name: o.name }, ...getSite(db(), o.id, site) });
  });

export const PATCH = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "site.update", async (_p, trace) => {
    const { org, site } = await params;
    const b = await body(req);
    trace.target = `site:${org}/${site}`;
    trace.details = { fields: Object.keys(b) };
    return NextResponse.json(updateSite(db(), orgRow(db(), org).id, site, b));
  });

export const DELETE = (req: NextRequest, { params }: Ctx) =>
  traced(req, "admin", "site.delete", async (_p, trace) => {
    const { org, site } = await params;
    trace.target = `site:${org}/${site}`;
    deleteSite(db(), orgRow(db(), org).id, site);
    return noContent();
  });
