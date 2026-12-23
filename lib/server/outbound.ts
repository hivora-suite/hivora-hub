// Outbound HTTP from the server (RSS feeds, vulnerability sources): bounded in time and size.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable, Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const NOT_PUBLIC = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) NOT_PUBLIC.addSubnet(net, bits, "ipv4");
const V6_PUBLIC = new BlockList(); // only global unicast is public: loopback, local, mapped IPv4 are outside
V6_PUBLIC.addSubnet("2000::", 3, "ipv6");
const V6_TUNNEL = new BlockList(); // Teredo and 6to4 (they carry an IPv4 address), documentation
for (const [net, bits] of [["2001::", 32], ["2002::", 16], ["2001:db8::", 32]] as const) V6_TUNNEL.addSubnet(net, bits, "ipv6");

/** Whether an IP address is on the internet (not this machine, its network or a cloud's metadata). */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !NOT_PUBLIC.check(ip, "ipv4");
  return family === 6 && V6_PUBLIC.check(ip, "ipv6") && !V6_TUNNEL.check(ip, "ipv6");
}

const DECODERS: Record<string, (() => Transform) | undefined> = { gzip: createGunzip, "x-gzip": createGunzip, deflate: createInflate, br: createBrotliDecompress };
const REFUSED = "address not allowed (internal network)";

/** Name resolution of the connection itself: the address checked is the one connected to (no DNS rebinding). */
const publicLookup: LookupFunction = (hostname, options, done) =>
  dnsLookup(hostname, { ...options, all: true }, (err, found) => {
    const list = found as LookupAddress[];
    if (err) return done(err, "", 0);
    if (!list.length || !list.every((a) => isPublicAddress(a.address))) return done(new Error(REFUSED), "", 0);
    if (options.all) return done(null, list);
    done(null, list[0].address, list[0].family);
  });

const get = (url: URL, signal: AbortSignal) =>
  new Promise<http.IncomingMessage>((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // An address written in the URL is not resolved: checked here (URL normalises 0x7f.1, 2130706433…).
    if (isIP(host) && !isPublicAddress(host)) return reject(new Error(REFUSED));
    (url.protocol === "https:" ? https : http)
      .get(url, { headers: { "User-Agent": "HivoraHub/1.0", "Accept-Encoding": "gzip, deflate, br" }, lookup: publicLookup, signal, agent: false }, resolve)
      .on("error", reject);
  });

/** Downloads an address given by a user (RSS feeds): public internet only, each redirect checked
 *  as well (no SSRF); 10 s and `maxBytes` (once decompressed) at most. */
export async function downloadPublic(address: string, { maxBytes }: { maxBytes: number }): Promise<string> {
  const signal = AbortSignal.timeout(10_000);
  let url = new URL(address);
  for (let hop = 0; hop <= 5; hop++) {
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("http(s) only");
    const res = await get(url, signal);
    const status = res.statusCode ?? 0;
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (status < 200 || status > 299) {
      res.destroy();
      throw new Error(`HTTP ${status}`);
    }
    const decoder = DECODERS[String(res.headers["content-encoding"] ?? "").toLowerCase()]?.();
    if (decoder) res.on("error", (e) => decoder.destroy(e));
    const stream: Readable = decoder ? res.pipe(decoder) : res;
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > maxBytes) throw new Error("response too large");
        chunks.push(chunk);
      }
    } finally {
      res.destroy();
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  throw new Error("too many redirects");
}

/** Downloads `url`, a source fixed in the code, as text: 10 s unless `timeout`, `maxBytes` at most (RAM sobriety). With `hosts`, the request
 *  and its final address after redirects must stay on them (fixed sources, no SSRF). */
export async function download(url: string, { maxBytes, hosts, timeout = 10_000 }: { maxBytes: number; hosts?: string[]; timeout?: number }): Promise<string> {
  const allowed = (u: string) => !hosts || hosts.includes(new URL(u).hostname);
  if (!allowed(url)) throw new Error("host not allowed");
  const res = await fetch(url, { headers: { "User-Agent": "HivoraHub/1.0" }, signal: AbortSignal.timeout(timeout), redirect: "follow" });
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
