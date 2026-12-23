import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { revealSecrets } from "@/lib/server/devices.mjs";
import { traced } from "@/lib/server/route";
import { ids } from "../../ids";

type Ctx = { params: Promise<{ org: string; site: string; device: string }> };

/** Reveals the device's secrets: operator and admin, POST (CSRF token), traced, never cached. */
export const POST = (req: NextRequest, { params }: Ctx) =>
  traced(req, "operator", "device.reveal", async (_p, trace) => {
    const { org, site, orgId, siteId } = await ids(params);
    const { device } = await params;
    trace.target = `device:${org}/${site}/${device}`;
    const secrets = revealSecrets(db(), orgId, siteId, device);
    trace.details = { fields: Object.keys(secrets) };
    return NextResponse.json(secrets, { headers: { "Cache-Control": "no-store" } });
  });
