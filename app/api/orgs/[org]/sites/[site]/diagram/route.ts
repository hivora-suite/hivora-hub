import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { MAX_SCENE_BYTES, OrgError, getDiagram, orgRow, saveDiagram, siteRow } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string; site: string }> };

const siteId = async (params: Ctx["params"]) => {
  const { org, site } = await params;
  return siteRow(db(), orgRow(db(), org).id, site).id as number;
};

export const GET = (req: NextRequest, { params }: Ctx) => traced(req, "viewer", null, async () => NextResponse.json(getDiagram(db(), await siteId(params))));

/** Body: { scene: JSON string, version: the one it was loaded at }. */
export const PUT = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "site.diagram_save", async (p, trace) => {
    const { org, site } = await params;
    trace.target = `site:${org}/${site}`;
    // Refused before reading: the body is not buffered past the limit (+ JSON escaping margin).
    if (Number(req.headers.get("content-length") ?? 0) > MAX_SCENE_BYTES * 1.5) throw new OrgError(413, "diagram_too_large", "5 MiB at most");
    const b = await body(req, MAX_SCENE_BYTES * 1.5);
    const saved = saveDiagram(db(), await siteId(params), b.scene, b.version, p.user.username);
    trace.details = { version: saved.version, elements: saved.elements };
    return NextResponse.json(saved);
  });
