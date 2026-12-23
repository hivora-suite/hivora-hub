import type { Feed } from "@/types/feed";
import { randomId } from "@/lib/utils";

export async function parseOpml(opmlText: string): Promise<{ feeds: Feed[]; errors: string[] }> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(opmlText, "text/xml");

  const errors: string[] = [];
  const feeds: Feed[] = [];

  const outlines = doc.getElementsByTagName("outline");

  function processOutline(outline: Element, parentCategory = "") {
    const xmlUrl = outline.getAttribute("xmlUrl");
    const text = outline.getAttribute("text") ?? outline.getAttribute("title") ?? "";
    const category = parentCategory || (outline.getAttribute("category") ?? (xmlUrl ? "imported" : text || "imported"));

    if (xmlUrl) {
      const feed: Feed = {
        id: `feed_${randomId()}`,
        url: xmlUrl,
        title: text || xmlUrl,
        category,
        enabled: true,
        fetchInterval: 30,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      feeds.push(feed);
    }

    for (let i = 0; i < outline.childNodes.length; i++) {
      const child = outline.childNodes[i];
      if (child.nodeType === 1) {
        processOutline(child as Element, category);
      }
    }
  }

  // Only start from top-level outlines; processOutline recurses into children.
  for (let i = 0; i < outlines.length; i++) {
    if (outlines[i].parentElement?.tagName === "body") processOutline(outlines[i]);
  }

  if (feeds.length === 0) {
    errors.push("Aucun flux RSS trouvé dans le fichier OPML");
  }

  return { feeds, errors };
}

export function generateOpml(feeds: Feed[]): string {
  const categories = new Map<string, Feed[]>();

  for (const feed of feeds) {
    if (!categories.has(feed.category)) {
      categories.set(feed.category, []);
    }
    categories.get(feed.category)!.push(feed);
  }

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<opml version="2.0">\n';
  xml += "  <head>\n";
  xml += "    <title>Hivora Hub - Flux RSS</title>\n";
  xml += `    <dateCreated>${new Date().toUTCString()}</dateCreated>\n`;
  xml += "  </head>\n";
  xml += "  <body>\n";

  for (const [category, catFeeds] of categories) {
    xml += `    <outline text="${escapeXml(category)}" title="${escapeXml(category)}">\n`;
    for (const feed of catFeeds) {
      xml += `      <outline type="rss" text="${escapeXml(feed.title)}" title="${escapeXml(feed.title)}" xmlUrl="${escapeXml(feed.url)}" htmlUrl="" category="${escapeXml(category)}" />\n`;
    }
    xml += "    </outline>\n";
  }

  xml += "  </body>\n";
  xml += "</opml>\n";

  return xml;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
