import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { body, noContent } from "@/lib/server/http";
import { deleteOrg, getOrg, updateOrg } from "@/lib/server/orgs.mjs";
import { traced } from "@/lib/server/route";

type Ctx = { params: Promise<{ org: string }> };

export const GET = (req: NextRequest, { params }: Ctx) => traced(req, "viewer", null, async () => NextResponse.json(getOrg(db(), (await params).org)));

export const PATCH = (req: NextRequest, { params }: Ctx) =>
  traced(req, "admin", "org.update", async (_p, trace) => {
    const { org } = await params;
    const b = await body(req);
    trace.target = `org:${org}`;
    trace.details = { fields: Object.keys(b) };
    return NextResponse.json(updateOrg(db(), org, b));
  });

export const DELETE = (req: NextRequest, { params }: Ctx) =>
  traced(req, "admin", "org.delete", async (_p, trace) => {
    const { org } = await params;
    trace.target = `org:${org}`;
    deleteOrg(db(), org);
    return noContent();
  });
