// Outbound HTTP from the server (RSS feeds, vulnerability sources): bounded in time and size.

/** Downloads `url` as text: 10 s, `maxBytes` at most (RAM sobriety). With `hosts`, the request
 *  and its final address after redirects must stay on them (fixed sources, no SSRF). */
export async function download(url: string, { maxBytes, hosts }: { maxBytes: number; hosts?: string[] }): Promise<string> {
  const allowed = (u: string) => !hosts || hosts.includes(new URL(u).hostname);
  if (!allowed(url)) throw new Error("host not allowed");
  const res = await fetch(url, { headers: { "User-Agent": "HivoraHub/1.0" }, signal: AbortSignal.timeout(10_000), redirect: "follow" });
  if (!allowed(res.url)) throw new Error("redirected off the allowed hosts");
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("response too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
