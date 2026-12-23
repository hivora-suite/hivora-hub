// Shared by the three source routes (certfr, kev, epss).
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { fail } from "@/lib/server/http";
import { traced } from "@/lib/server/route";
import { SourceError } from "@/lib/server/vulns";

/** Any signed-in account; a failed outbound fetch is traced (the source, never the response). */
export const source = (req: NextRequest, name: string, run: () => Promise<unknown>) =>
  traced(req, "viewer", null, async (p) => {
    try {
      return NextResponse.json(await run(), { headers: { "Cache-Control": "private, max-age=3600" } });
    } catch (e) {
      const reason = e instanceof Error ? e.message.slice(0, 200) : "unreadable";
      audit(req, p.user, "vulns.fetch", { target: `${name}:${req.nextUrl.search.slice(0, 300)}`, outcome: "failed", details: { reason } });
      return e instanceof SourceError ? fail(400, "invalid_reference", reason) : fail(502, "source_unreachable", reason);
    }
  });
