import type { NextRequest } from "next/server";
import { certfr } from "@/lib/server/vulns";
import { source } from "../source";

/** ?ref=CERTFR-2026-AVI-1569 */
export const GET = (req: NextRequest) => source(req, "certfr", () => certfr(req.nextUrl.searchParams.get("ref") ?? ""));
