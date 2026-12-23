import type { NextRequest } from "next/server";
import { nvd } from "@/lib/server/vulns";
import { source } from "../source";

/** ?by=pub|mod&start=…&end=…&page=0 (ISO dates, 120 days apart at most) */
export const GET = (req: NextRequest) => {
  const q = (k: string) => req.nextUrl.searchParams.get(k) ?? "";
  return source(req, "nvd", () => nvd(q("by"), q("start"), q("end"), q("page")));
};
