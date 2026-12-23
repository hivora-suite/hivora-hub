import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { listDiagramHistory, orgRow, siteRow } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string; site: string }> };

/** The past versions of the site's diagram, newest first, without their scenes. */
export const GET = (req: NextRequest, { params }: Ctx) =>
  traced(req, "viewer", null, async () => {
    const { org, site } = await params;
    return NextResponse.json({ items: listDiagramHistory(db(), siteRow(db(), orgRow(db(), org).id, site).id) });
  });
