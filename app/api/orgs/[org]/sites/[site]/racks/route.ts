import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { createRack, listRacks } from "@/lib/server/racks.mjs";
import { traced } from "@/lib/server/route";
import { ids } from "../devices/ids";

type Ctx = { params: Promise<{ org: string; site: string }> };

/** The site's racks, each with the devices it holds. */
export const GET = (req: NextRequest, { params }: Ctx) => traced(req, "viewer", null, async () => NextResponse.json(listRacks(db(), (await ids(params)).siteId)));

export const POST = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "rack.create", async (_p, trace) => {
    const { org, site, siteId } = await ids(params);
    const b = await body(req);
    trace.target = `site:${org}/${site}`;
    trace.details = { name: typeof b.name === "string" ? b.name.slice(0, 100) : null, height: b.height ?? 42 };
    const r = createRack(db(), siteId, b);
    trace.target = `rack:${org}/${site}/${r.id}`;
    return NextResponse.json(r, { status: 201 });
  });
