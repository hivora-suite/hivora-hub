import type { NextRequest } from "next/server";
import { audit, clientIp } from "@/lib/server/audit";
import { db } from "@/lib/server/db";
import { body, fail, noContent, str } from "@/lib/server/http";
import { SEALED, VaultError, keyringExists, passphraseRootKey, unlock, unlocked } from "@/lib/server/vault.mjs";

// Sealed mode (HIVORA_HUB_SEALED=1): the passphrase typed after each start. No account exists yet
// (the accounts are inside the sealed database), so the guard is a throttle per client
// address (one client cannot lock the others out), one attempt at a time; failures are kept in memory (bounded) and written to the audit trail once the database opens.
const FREE = 5;
const MAX_DELAY_MS = 15 * 60_000;
const MAX_CLIENTS = 10_000; // RAM bound: the oldest go first
const clients = new Map<string, { failures: number; until: number }>();
let failures = 0;
let busy = false;
const pending: { at: number; ip: string | null; userAgent: string | null }[] = [];

export async function POST(req: NextRequest) {
  if (!SEALED) return fail(404, "not_found", "not a sealed hub");
  if (unlocked()) return fail(409, "already_unlocked", "the hub is already unlocked");
  if (!keyringExists()) return fail(503, "not_initialized", "run `hivora-hub init-sealed` in the container first");
  const ip = clientIp(req) ?? "";
  const wait = (clients.get(ip)?.until ?? 0) - Date.now();
  if (wait > 0) return fail(429, "too_many_attempts", "too many failed attempts", { retry_after: Math.ceil(wait / 1000) });
  if (busy) return fail(429, "busy", "an unlock attempt is running");

  busy = true;
  try {
    unlock(passphraseRootKey(str((await body(req)).passphrase, 1024)));
  } catch (e) {
    if (!(e instanceof VaultError)) throw e;
    failures += 1;
    const n = (clients.get(ip)?.failures ?? 0) + 1;
    clients.delete(ip); // back at the end: the most recent
    clients.set(ip, { failures: n, until: n >= FREE ? Date.now() + Math.min(1000 * 2 ** (n - FREE), MAX_DELAY_MS) : 0 });
    if (clients.size > MAX_CLIENTS) clients.delete(clients.keys().next().value!);
    if (pending.length < 100) pending.push({ at: Date.now(), ip: clientIp(req), userAgent: req.headers.get("user-agent") });
    return fail(401, "bad_passphrase", "wrong passphrase");
  } finally {
    busy = false;
  }
  db(); // opens the database ("service.unlocked")
  for (const f of pending.splice(0)) {
    audit(null, null, "service.unlock", { outcome: "failed", details: { reason: "bad_passphrase", at: f.at, ip: f.ip, userAgent: f.userAgent?.slice(0, 200) } });
  }
  audit(req, null, "service.unlock", { details: { failedAttemptsBefore: failures } });
  failures = 0;
  clients.clear();
  return noContent();
}
