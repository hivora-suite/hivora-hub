import type { NextRequest } from "next/server";
import { kev } from "@/lib/server/vulns";
import { source } from "../source";

export const GET = (req: NextRequest) => source(req, "kev", kev);
