import type { NextRequest } from "next/server";
import { epss } from "@/lib/server/vulns";
import { source } from "../source";

/** ?cve=CVE-…,CVE-… (100 at most) */
export const GET = (req: NextRequest) => source(req, "epss", () => epss((req.nextUrl.searchParams.get("cve") ?? "").split(",")));
