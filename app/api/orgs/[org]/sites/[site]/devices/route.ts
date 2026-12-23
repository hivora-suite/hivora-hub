import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body } from "@/lib/server/http";
import { createDevice, listDevices } from "@/lib/server/devices.mjs";
import { traced } from "@/lib/server/route";
import { ids } from "./ids";

type Ctx = { params: Promise<{ org: string; site: string }> };

/** ?q=…&offset=… (200 per page) */
export const GET = (req: NextRequest, { params }: Ctx) =>
  traced(req, "viewer", null, async () => {
    const { siteId } = await ids(params);
    const sp = req.nextUrl.searchParams;
    return NextResponse.json(listDevices(db(), siteId, { q: sp.get("q") ?? "", offset: Number(sp.get("offset") ?? 0) }));
  });

export const POST = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "device.create", async (_p, trace) => {
    const { org, site, orgId, siteId } = await ids(params);
    const b = await body(req);
    trace.target = `site:${org}/${site}`;
    trace.details = { name: typeof b.name === "string" ? b.name.slice(0, 100) : null, secrets: b.secrets ? Object.keys(b.secrets as object) : [] };
    const d = createDevice(db(), orgId, siteId, b);
    trace.target = `device:${org}/${site}/${d.id}`;
    return NextResponse.json(d, { status: 201 });
  });
