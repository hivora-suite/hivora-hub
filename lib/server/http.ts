import { NextResponse } from "next/server";

/** Error body shared with lib/api/client.ts: `code` is stable, the UI translates it. */
export function fail(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, details } }, { status });
}

export const noContent = () => new NextResponse(null, { status: 204 });

/** JSON body with only string fields read by the caller; anything else is a 400. */
export async function body<T extends Record<string, unknown>>(req: Request): Promise<Partial<T>> {
  try {
    const data = await req.json();
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max = 1024) => (typeof v === "string" && v.length <= max ? v : "");
