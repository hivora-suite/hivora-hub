import { NextRequest, NextResponse } from "next/server";
import Parser from "rss-parser";
import { guard } from "@/lib/server/auth";
import { fail } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { download } from "@/lib/server/outbound";

// Browsers can't fetch most feeds (CORS): the server fetches + parses, the browser stores in Dexie.
// ponytail: authenticated users may point this at internal URLs (SSRF); add an allow/deny list if the hub gets untrusted users.
const parser = new Parser();
const MAX_BYTES = 5 * 1024 * 1024; // RAM sobriety: a feed larger than this is refused

/** The feed, with bare "&" repaired (common in real feeds, invalid XML). */
const fetchFeed = async (url: string) => (await download(url, { maxBytes: MAX_BYTES })).replace(/&(?!#\d+;|#x[\da-f]+;|[a-z][\w.-]*;)/gi, "&amp;");

export async function GET(req: NextRequest) {
  const p = await guard(req);
  if (p instanceof Response) return p;

  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (!/^https?:\/\//i.test(url)) return fail(400, "invalid_url", "http(s) URL required");
  // Failed outbound requests are traced (the URL, never the response); successes would flood the journal.
  const trace = (details: Record<string, unknown>) => audit(req, p.user, "rss.fetch", { target: url.slice(0, 500), outcome: "failed", details });

  try {
    const feed = await parser.parseString(await fetchFeed(url));
    const items = feed.items.map((i) => ({
      title: i.title,
      link: i.link,
      content: i.content,
      contentSnippet: i.contentSnippet,
      isoDate: i.isoDate ?? i.pubDate,
      author: i.creator,
      categories: i.categories ?? [],
    }));
    return NextResponse.json({ title: feed.title, items });
  } catch (error) {
    trace({ reason: error instanceof Error ? error.message.slice(0, 200) : "unreadable" });
    return fail(502, "feed_unreadable", error instanceof Error ? error.message : "feed unreadable");
  }
}
