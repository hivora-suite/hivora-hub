import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body, noContent } from "@/lib/server/http";
import { deleteRack, updateRack } from "@/lib/server/racks.mjs";
import { traced } from "@/lib/server/route";
import { ids } from "../../devices/ids";

type Ctx = { params: Promise<{ org: string; site: string; rack: string }> };

export const PATCH = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "rack.update", async (_p, trace) => {
    const { org, site, siteId } = await ids(params);
    const { rack } = await params;
    const b = await body(req);
    trace.target = `rack:${org}/${site}/${rack}`;
    trace.details = { fields: Object.keys(b) };
    return NextResponse.json(updateRack(db(), siteId, rack, b));
  });

/** Its devices stay on the site, out of any rack. */
export const DELETE = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "rack.delete", async (_p, trace) => {
    const { org, site, siteId } = await ids(params);
    const { rack } = await params;
    trace.target = `rack:${org}/${site}/${rack}`;
    deleteRack(db(), siteId, rack);
    return noContent();
  });
