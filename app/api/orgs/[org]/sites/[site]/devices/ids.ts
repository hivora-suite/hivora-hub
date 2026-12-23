import { db } from "@/lib/server/db";
import { orgRow, siteRow } from "@/lib/server/orgs.mjs";

/** The organisation and site ids of a device path (404 if either is unknown). */
export async function ids(params: Promise<{ org: string; site: string }>) {
  const { org, site } = await params;
  const orgId = orgRow(db(), org).id as number;
  return { org, site, orgId, siteId: siteRow(db(), orgId, site).id as number };
}
