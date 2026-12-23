import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body, noContent } from "@/lib/server/http";
import { deleteDevice, updateDevice } from "@/lib/server/devices.mjs";
import { traced } from "@/lib/server/route";
import { ids } from "../ids";

type Ctx = { params: Promise<{ org: string; site: string; device: string }> };

export const PATCH = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "device.update", async (_p, trace) => {
    const { org, site, orgId, siteId } = await ids(params);
    const { device } = await params;
    const b = await body(req);
    trace.target = `device:${org}/${site}/${device}`;
    // Field names only; for secrets, which ones were set (never their values).
    trace.details = { fields: Object.keys(b), ...(b.secrets !== undefined && { secrets: b.secrets ? Object.keys(b.secrets as object) : "cleared" }) };
    return NextResponse.json(updateDevice(db(), orgId, siteId, device, b));
  });

export const DELETE = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "device.delete", async (_p, trace) => {
    const { org, site, siteId } = await ids(params);
    const { device } = await params;
    trace.target = `device:${org}/${site}/${device}`;
    deleteDevice(db(), siteId, device);
    return noContent();
  });
