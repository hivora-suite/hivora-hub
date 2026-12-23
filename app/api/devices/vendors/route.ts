import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { vendorInventory } from "@/lib/server/devices.mjs";
import { traced } from "@/lib/server/route";

/** Devices per vendor, all organisations (crossing with "Failles"). */
export const GET = (req: NextRequest) => traced(req, "viewer", null, () => NextResponse.json(vendorInventory(db())));
