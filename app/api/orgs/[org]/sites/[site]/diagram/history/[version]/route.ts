import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { OrgError, getDiagramVersion, orgRow, restoreDiagram, siteRow } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string; site: string; version: string }> };

const target = async (params: Ctx["params"]) => {
  const { org, site, version } = await params;
  const v = Number(version);
  if (!Number.isSafeInteger(v) || v < 1) throw new OrgError(404, "not_found", "no such diagram version");
  return { org, site, siteId: siteRow(db(), orgRow(db(), org).id, site).id as number, version: v };
};

/** One past version, its scene included. */
export const GET = (req: NextRequest, { params }: Ctx) =>
  traced(req, "viewer", null, async () => {
    const t = await target(params);
    return NextResponse.json(getDiagramVersion(db(), t.siteId, t.version));
  });

/** Restores it as a new version. Body: { version: the current one, as loaded }. */
export const POST = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "site.diagram_restore", async (p, trace) => {
    const { org, site, version } = await params;
    trace.target = `site:${org}/${site}`;
    trace.details = { from: version };
    const t = await target(params);
    const b = await body(req);
    const saved = restoreDiagram(db(), t.siteId, t.version, b.version, p.user.username);
    trace.details = { from: t.version, version: saved.version, elements: saved.elements };
    return NextResponse.json(saved);
  });
