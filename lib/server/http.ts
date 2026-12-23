import { NextResponse } from "next/server";

/** Error body shared with lib/api/client.ts: `code` is stable, the UI translates it. */
export function fail(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, details } }, { status });
}

export const noContent = () => new NextResponse(null, { status: 204 });

/** JSON body with only string fields read by the caller; anything else is a 400. Never more than
 *  `maxBytes` in memory (the login page reads one before any authentication): beyond, as if empty. */
export async function body<T extends Record<string, unknown>>(req: Request, maxBytes = 1024 * 1024): Promise<Partial<T>> {
  try {
    if (!req.body || Number(req.headers.get("content-length") ?? 0) > maxBytes) return {};
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > maxBytes) return {};
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max = 1024) => (typeof v === "string" && v.length <= max ? v : "");
