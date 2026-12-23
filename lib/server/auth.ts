/**
 * Authentication, same policy as Hivora Panel (auth/service.py):
 * - no self-registration: admins create accounts with a temporary password;
 * - password >= 10 chars, not the username nor "admin"; changed before anything else;
 * - 5 failed logins, then an exponential delay (max 15 min) per account and per client;
 * - opaque sessions (only the token hash is stored), idle 12 h, absolute 30 days,
 *   HttpOnly + SameSite=Strict cookie, CSRF header on every mutating request;
 * - TOTP codes accepted once, recovery codes (keyed hashes), seeds sealed (AES-256-GCM);
 * - HIVORA_HUB_ACCESS=public: TOTP mandatory for every account, cannot be turned off;
 * - passwords: Argon2id + salt + pepper (lib/server/vault.mjs); every event in the audit trail.
 */
import { authenticator } from "otplib";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { audit, clientIp } from "./audit";
import { db } from "./db";
import { DEFAULT_ADMIN } from "./schema.mjs";
import { lookupHash, open, seal, sha256, token } from "./crypto";
import { fail } from "./http";
import { VaultError, hashPassword as argon2Hash, verifyPassword as argon2Verify } from "./vault.mjs";

export type Role = "viewer" | "operator" | "admin";
const LEVEL: Record<Role, number> = { viewer: 0, operator: 1, admin: 2 };

export const PUBLIC = process.env.HIVORA_HUB_ACCESS === "public";
export const SESSION_COOKIE = "hub_session";
const IDLE_MS = 12 * 3600_000;
const MAX_MS = 30 * 86400_000;
const LAST_SEEN_RESOLUTION_MS = 60_000;
export const MIN_PASSWORD_LENGTH = 10;

export interface UserRow {
  id: number;
  username: string;
  display_name: string | null;
  email: string | null;
  password_hash: string;
  role: Role;
  must_change_password: number;
  disabled: number;
  totp_sealed: string | null;
  totp_enabled: number;
  recovery_codes: string;
  oidc_subject: string | null;
  created_at: number;
  last_login_at: number | null;
}

export interface Principal {
  user: UserRow;
  sessionId: number;
  csrf: string;
}

/** What the browser may know about its own account. */
export function me(user: UserRow, csrf: string) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    email: user.email,
    role: user.role,
    mustChangePassword: !!user.must_change_password,
    totpEnabled: !!user.totp_enabled,
    totpRequired: PUBLIC,
    csrfToken: csrf,
  };
}

export const getUser = (id: number) => db().prepare("SELECT * FROM user WHERE id = ?").get(id) as UserRow | undefined;

/** Display name: trimmed, 1–64 printable characters; empty means "use the username". */
export function cleanDisplayName(v: unknown): string | null | undefined {
  if (typeof v !== "string") return undefined;
  const name = v.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!name) return null;
  return name.length <= 64 && !/[\p{Cc}\p{Cf}<>]/u.test(name) ? name : undefined;
}

// --- passwords ------------------------------------------------------------------
/** null when acceptable, else the error code. */
export function passwordProblem(password: string, username: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "weak_password";
  if ([username.toLowerCase(), DEFAULT_ADMIN].includes(password.toLowerCase())) return "weak_password";
  return null;
}

export const hashPassword = (p: string): string => argon2Hash(p);
export const verifyPassword = (p: string, stored: string): boolean => argon2Verify(p, stored);
let dummy: string | null = null;
/** Verified when the account does not exist, so timing does not reveal usernames. */
const dummyHash = () => (dummy ??= hashPassword(token()));

// --- login throttling (in memory: one process serves the hub) ------------------------
const FREE_ATTEMPTS = 5;
const MAX_DELAY_MS = 15 * 60_000;
const ATTEMPTS_CAP = 10_000; // RAM bound: entries idle for an hour go first
const attempts = new Map<string, { failures: number; until: number; last: number }>();

export function throttled(keys: string[]): number {
  const now = Date.now();
  const waits = keys.map((k) => (attempts.get(k)?.until ?? 0) - now).filter((w) => w > 0);
  return waits.length ? Math.ceil(Math.max(...waits) / 1000) : 0;
}

function failure(keys: string[]) {
  const now = Date.now();
  if (attempts.size > ATTEMPTS_CAP) for (const [k, e] of attempts) if (e.last < now - 3600_000 && e.until < now) attempts.delete(k);
  for (const k of keys) {
    const e = attempts.get(k) ?? { failures: 0, until: 0, last: now };
    e.failures += 1;
    e.last = now;
    if (e.failures >= FREE_ATTEMPTS) e.until = Date.now() + Math.min(1000 * 2 ** (e.failures - FREE_ATTEMPTS), MAX_DELAY_MS);
    attempts.set(k, e);
  }
}

/** Throttle keys: the account and the client address. */
function throttleKeys(req: NextRequest, username: string) {
  const ip = clientIp(req);
  return ip ? [`user:${username}`, `ip:${ip}`] : [`user:${username}`];
}

// --- TOTP -----------------------------------------------------------------------
const usedStep = new Map<number, number>(); // ponytail: in memory; a restart reopens at most the 90 s window

export function totpEnroll(user: UserRow): { secret: string; uri: string } {
  const secret = authenticator.generateSecret();
  db().prepare("UPDATE user SET totp_sealed = ?, totp_enabled = 0 WHERE id = ?").run(seal(secret, `totp:${user.id}`), user.id);
  return { secret, uri: authenticator.keyuri(user.username, "Hivora Hub", secret) };
}

/** A valid code not used before (replay refused). */
export function totpAccept(user: UserRow, code: string): boolean {
  if (!user.totp_sealed || !/^\d{6}$/.test(code)) return false;
  const delta = authenticator.checkDelta(code, open(user.totp_sealed, `totp:${user.id}`));
  if (delta === null) return false;
  const step = Math.floor(Date.now() / 30_000) + delta;
  if (step <= (usedStep.get(user.id) ?? -1)) return false;
  usedStep.set(user.id, step);
  return true;
}

/** A TOTP code, or a recovery code (then used up). */
function totpCheck(user: UserRow, code: string): "totp" | "recovery_code" | null {
  if (totpAccept(user, code)) return "totp";
  const hashes: string[] = JSON.parse(user.recovery_codes);
  const i = hashes.indexOf(lookupHash(code.trim().toLowerCase()));
  if (i < 0) return null;
  hashes.splice(i, 1);
  db().prepare("UPDATE user SET recovery_codes = ? WHERE id = ?").run(JSON.stringify(hashes), user.id);
  return "recovery_code";
}

/** Ten recovery codes, shown once; only their hashes are kept. */
export function newRecoveryCodes(userId: number): string[] {
  const codes = Array.from({ length: 10 }, () => token(6).toLowerCase().replace(/[^a-z0-9]/g, "x").slice(0, 8)).map(
    (c) => `${c.slice(0, 4)}-${c.slice(4)}`
  );
  db().prepare("UPDATE user SET recovery_codes = ? WHERE id = ?").run(JSON.stringify(codes.map((c) => lookupHash(c))), userId);
  return codes;
}

export function clearTotp(userId: number) {
  db().prepare("UPDATE user SET totp_enabled = 0, totp_sealed = NULL, recovery_codes = '[]' WHERE id = ?").run(userId);
}

// --- sessions -------------------------------------------------------------------
export async function startSession(req: NextRequest, user: UserRow) {
  const raw = token();
  const csrf = token(24);
  const now = Date.now();
  const info = db()
    .prepare("INSERT INTO session (user_id, token_hash, csrf_token, user_agent, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(user.id, sha256(raw), csrf, (req.headers.get("user-agent") ?? "").slice(0, 300) || null, now, now, now + MAX_MS);
  db().prepare("UPDATE user SET last_login_at = ? WHERE id = ?").run(now, user.id);
  (await cookies()).set(SESSION_COOKIE, raw, {
    httpOnly: true,
    sameSite: "strict",
    secure: PUBLIC,
    path: "/",
    maxAge: MAX_MS / 1000,
  });
  return { sessionId: Number(info.lastInsertRowid), csrf };
}

export function revokeSessions(userId: number, keep?: number) {
  if (keep === undefined) db().prepare("DELETE FROM session WHERE user_id = ?").run(userId);
  else db().prepare("DELETE FROM session WHERE user_id = ? AND id != ?").run(userId, keep);
}

export async function endSession(sessionId: number) {
  db().prepare("DELETE FROM session WHERE id = ?").run(sessionId);
  (await cookies()).delete(SESSION_COOKIE);
}

async function authenticate(req: NextRequest): Promise<Principal | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const s = db().prepare("SELECT * FROM session WHERE token_hash = ?").get(sha256(raw)) as
    | { id: number; user_id: number; csrf_token: string; last_seen_at: number; expires_at: number }
    | undefined;
  if (!s) return null;
  const now = Date.now();
  const user = getUser(s.user_id);
  if (s.expires_at <= now || s.last_seen_at + IDLE_MS <= now || !user || user.disabled) {
    db().prepare("DELETE FROM session WHERE id = ?").run(s.id);
    const reason = !user ? "user_deleted" : user.disabled ? "user_disabled" : s.expires_at <= now ? "max_age" : "idle";
    audit(req, user ?? null, "session.expired", { target: `session:${s.id}`, outcome: "denied", details: { reason } });
    return null;
  }
  if (now - s.last_seen_at >= LAST_SEEN_RESOLUTION_MS) db().prepare("UPDATE session SET last_seen_at = ? WHERE id = ?").run(now, s.id);
  return { user, sessionId: s.id, csrf: s.csrf_token };
}

/**
 * Every API route starts with this. `stage`: what a session still owing a step may reach —
 * "password": me, password, logout (allowed before the initial password is changed);
 * "totp": also TOTP enrollment (public mode, before TOTP is set up).
 */
export async function guard(
  req: NextRequest,
  { role = "viewer", stage }: { role?: Role; stage?: "password" | "totp" } = {}
): Promise<Principal | Response> {
  const sealed = sealedResponse(() => db());
  if (sealed) return sealed;
  const p = await authenticate(req);
  const path = req.nextUrl.pathname;
  const refuse = (status: number, code: string, message: string) => {
    // Anonymous reads are the login page probing its session: not worth a trail entry.
    if (p || !["GET", "HEAD"].includes(req.method)) {
      audit(req, p?.user ?? null, "access.denied", { target: `${req.method} ${path}`, outcome: "denied", details: { reason: code } });
    }
    return fail(status, code, message);
  };
  if (!p) return refuse(401, "not_authenticated", "not authenticated");
  if (!["GET", "HEAD"].includes(req.method) && req.headers.get("x-csrf-token") !== p.csrf) {
    return refuse(403, "csrf_failed", "missing or invalid CSRF token");
  }
  if (p.user.must_change_password && stage !== "password") {
    return refuse(403, "password_change_required", "change the temporary password first");
  }
  if (PUBLIC && !p.user.totp_enabled && !stage) {
    return refuse(403, "totp_setup_required", "two-factor authentication is required");
  }
  if (LEVEL[p.user.role] < LEVEL[role]) return refuse(403, "forbidden", "insufficient role");
  return p;
}

/** 503 while the hub is sealed or misconfigured (no key): the UI then shows the unlock page. */
export function sealedResponse(run: () => unknown): Response | null {
  try {
    run();
    return null;
  } catch (e) {
    if (e instanceof VaultError) return fail(503, e.code === "sealed" ? "sealed" : "vault_unavailable", e.message);
    throw e;
  }
}

// --- login ----------------------------------------------------------------------
export async function login(req: NextRequest, usernameIn: string, password: string, code: string) {
  const sealed = sealedResponse(() => db());
  if (sealed) return sealed;
  const username = usernameIn.trim().toLowerCase();
  const target = `user:${username}`;
  const keys = throttleKeys(req, username);
  const wait = throttled(keys);
  if (wait) {
    audit(req, null, "auth.login", { target, outcome: "denied", details: { reason: "throttled", retryAfter: wait } });
    return fail(429, "too_many_attempts", "too many failed attempts", { retry_after: wait });
  }

  const user = db().prepare("SELECT * FROM user WHERE username = ?").get(username) as UserRow | undefined;
  const valid = verifyPassword(password, user?.password_hash ?? dummyHash());
  if (!user || !valid || user.disabled) {
    failure(keys);
    const reason = !user ? "unknown_user" : !valid ? "bad_password" : "disabled";
    audit(req, user ?? null, "auth.login", { target, outcome: "failed", details: { reason, method: "password" } });
    return fail(401, "invalid_credentials", "invalid username or password");
  }
  let second: string | null = null;
  if (user.totp_enabled) {
    if (!code) return fail(401, "totp_required", "TOTP code required");
    second = totpCheck(user, code);
    if (!second) {
      failure(keys);
      audit(req, user, "auth.login", { target, outcome: "failed", details: { reason: "bad_totp", method: "password" } });
      return fail(401, "invalid_credentials", "invalid TOTP code");
    }
  }
  for (const k of keys) attempts.delete(k);
  audit(req, user, "auth.login", { target, details: { method: "password", secondFactor: second } });
  return user;
}
