// Encrypted storage and key handling, shared by the server (lib/server/db.ts) and the CLI.
// Cryptographic choices follow ANSSI's guide (RGS B1): AES-256, SHA-2, HKDF key separation,
// Argon2id for passwords and passphrases, fresh random nonces and salts.
//
// Key hierarchy:
//   root key (32 B)  ─ mode "file": a Docker secret outside the data volume (HIVORA_HUB_KEY_FILE)
//                    └ mode "sealed": Argon2id(passphrase), typed at each start, kept in memory only
//   └ KEK = HKDF(root, "kek") wraps the data master key (DMK, random 32 B) in keyring.json
//     └ HKDF(DMK, purpose): db (SQLCipher page key), field (AES-256-GCM sealing),
//       pepper (Argon2id secret), lookup (keyed hashes), audit (HMAC chain)
// A copy of the data volume alone (database + keyring) reveals nothing.
import { argon2Sync, createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { SCHEMA, migrate } from "./schema.mjs";

export const DB_PATH = process.env.HIVORA_HUB_DB ?? "data/hub.db";
export const DATA_DIR = dirname(DB_PATH);
export const SEALED = process.env.HIVORA_HUB_SEALED === "1";
process.umask(0o077); // database, WAL, keyring and backups: owner only
const KEY_FILE = process.env.HIVORA_HUB_KEY_FILE ?? "/run/secrets/master_key";
const KEYRING = join(DATA_DIR, "keyring.json");
const KEYRING_AAD = Buffer.from("hivora-hub/keyring/v1");

// Memory costs (RAM sobriety, project rules): passwords 19 MiB, computed synchronously so at most one
// runs at a time; the passphrase KDF is heavier (64 MiB) but runs once per start.
const PASSWORD_KDF = { memory: 19456, passes: 2, parallelism: 1 };
const PASSPHRASE_KDF = { memory: 65536, passes: 4, parallelism: 1 };
export const MIN_PASSPHRASE_LENGTH = 20;

export class VaultError extends Error {
  /** @param {"sealed"|"not_initialized"|"bad_key"|"key_file"|"legacy_db"} code */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** @type {{ dmk: Buffer, db: Buffer, field: Buffer, pepper: Buffer, lookup: Buffer, audit: Buffer, org: Buffer } | null} */
let keys = null;
export const unlocked = () => keys !== null;
export const keyringExists = () => existsSync(KEYRING);

const sub = (ikm, purpose) => Buffer.from(hkdfSync("sha256", ikm, Buffer.alloc(0), `hivora-hub/${purpose}/v1`, 32));

function gcm(key, plain, aad) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv).setAAD(aad);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
function ungcm(key, raw, aad) {
  const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12)).setAAD(aad);
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
}

function readKeyring() {
  if (!existsSync(KEYRING)) throw new VaultError("not_initialized", "no keyring: the hub is not initialized");
  return JSON.parse(readFileSync(KEYRING, "utf8"));
}

function writeKeyring(ring, { replace = false } = {}) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${KEYRING}.tmp`;
  writeFileSync(tmp, JSON.stringify(ring, null, 2), { mode: 0o600, flag: "w" });
  if (!replace && existsSync(KEYRING)) throw new VaultError("bad_key", "keyring already exists");
  renameSync(tmp, KEYRING);
}

// --- root key ---------------------------------------------------------------------
/** Mode "file": the Docker secret. Refused inside the data volume (it would be copied with it). */
export function fileRootKey(path = KEY_FILE) {
  let real;
  try {
    real = realpathSync(path);
  } catch {
    throw new VaultError("key_file", `master key file not found: ${path}`);
  }
  mkdirSync(DATA_DIR, { recursive: true });
  const rel = relative(realpathSync(DATA_DIR), real);
  if (!rel.startsWith("..") && !isAbsolute(rel)) throw new VaultError("key_file", "the master key must not be inside the data volume");
  const key = Buffer.from(readFileSync(real, "utf8").trim(), "base64");
  if (key.length !== 32) throw new VaultError("key_file", "the master key must be 32 random bytes, base64 (openssl rand -base64 32)");
  return key;
}

/** Mode "sealed": Argon2id(passphrase, salt of the keyring). */
export function passphraseRootKey(passphrase, kdf = readKeyring().kdf) {
  return argon2Sync("argon2id", { message: passphrase, nonce: Buffer.from(kdf.salt, "base64"), tagLength: 32, ...kdf.params });
}

export function newSealedKdf() {
  return { salt: randomBytes(16).toString("base64"), params: PASSPHRASE_KDF };
}

// --- keyring ----------------------------------------------------------------------
/** First start: a new data master key, wrapped under the root key. */
export function initKeyring(root, kdf) {
  const dmk = randomBytes(32);
  writeKeyring({ v: 1, mode: kdf ? "sealed" : "file", kdf, wrapped: gcm(sub(root, "kek"), dmk, KEYRING_AAD).toString("base64"), createdAt: Date.now() });
  install(dmk);
}

/** Unwraps the data master key; a wrong root key fails the GCM tag. */
export function unlock(root) {
  const ring = readKeyring();
  let dmk;
  try {
    dmk = ungcm(sub(root, "kek"), Buffer.from(ring.wrapped, "base64"), KEYRING_AAD);
  } catch {
    throw new VaultError("bad_key", "wrong master key or passphrase");
  }
  install(dmk);
}

/** Re-wraps the data master key under a new root (key rotation; data untouched). */
export function rewrap(newRoot, kdf) {
  if (!keys) throw new VaultError("sealed", "unlock first");
  const ring = readKeyring();
  writeKeyring({ ...ring, mode: kdf ? "sealed" : "file", kdf, wrapped: gcm(sub(newRoot, "kek"), keys.dmk, KEYRING_AAD).toString("base64"), rotatedAt: Date.now() }, { replace: true });
}

function install(dmk) {
  keys = { dmk, db: sub(dmk, "db"), field: sub(dmk, "field"), pepper: sub(dmk, "pepper"), lookup: sub(dmk, "lookup"), audit: sub(dmk, "audit"), org: sub(dmk, "org") };
}

/** Mode "file" only: unlock from the Docker secret, creating the keyring on first start. */
export function unlockFromFile() {
  const root = fileRootKey();
  if (keyringExists()) unlock(root);
  else initKeyring(root);
}

// --- database ---------------------------------------------------------------------
/** The encrypted database: SQLCipher 4 (AES-256-CBC + HMAC-SHA512 per page), raw 256-bit key. */
export function openDatabase() {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  if (existsSync(join(DATA_DIR, "hub.sqlite")) || existsSync(join(DATA_DIR, "secret.key"))) {
    throw new VaultError("legacy_db", "plaintext data from an older version found (hub.sqlite, secret.key): reset the volume");
  }
  const db = new Database(DB_PATH);
  db.pragma("cipher = 'sqlcipher'");
  db.pragma("legacy = 4");
  db.pragma(`key = "x'${keys.db.toString("hex")}'"`);
  try {
    db.pragma("journal_mode = WAL");
  } catch {
    db.close();
    throw new VaultError("bad_key", "the database does not open with this key");
  }
  // RAM sobriety: 2 MiB page cache, no memory map; erased data is overwritten.
  db.pragma("cache_size = -2048");
  db.pragma("mmap_size = 0");
  db.pragma("secure_delete = ON");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// --- field sealing ----------------------------------------------------------------
/** AES-256-GCM, random 96-bit nonce; `aad` binds the value to its place (e.g. "user:3:totp"). */
export function seal(plain, aad) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return gcm(keys.field, Buffer.from(plain, "utf8"), Buffer.from(aad)).toString("base64");
}
export function open(sealed, aad) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return ungcm(keys.field, Buffer.from(sealed, "base64"), Buffer.from(aad)).toString("utf8");
}

// --- per-organisation keys ----------------------------------------------------------
// Each organisation has its own random data key, wrapped (AES-256-GCM) by the "org" subkey of the
// DMK and stored on its row: deleting the organisation destroys its key (crypto-shredding);
// rotate-key rewraps the DMK only, so organisation keys are untouched.
const orgAad = (orgId) => Buffer.from(`org:${orgId}:key`);
const orgKey = (wrapped, orgId) => ungcm(keys.org, Buffer.from(wrapped, "base64"), orgAad(orgId));

/** A new organisation key, wrapped for organisation `orgId`. */
export function newOrgKey(orgId) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return gcm(keys.org, randomBytes(32), orgAad(orgId)).toString("base64");
}
/** Like seal(), with the organisation's key; `aad` binds the value to its place ("device:7:secrets"). */
export function sealForOrg(wrapped, orgId, plain, aad) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return gcm(orgKey(wrapped, orgId), Buffer.from(plain, "utf8"), Buffer.from(aad)).toString("base64");
}
export function openForOrg(wrapped, orgId, sealed, aad) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return ungcm(orgKey(wrapped, orgId), Buffer.from(sealed, "base64"), Buffer.from(aad)).toString("utf8");
}

/** Keyed hash (HMAC-SHA256) for values looked up but never read back (recovery codes). */
export function lookupHash(value) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  return createHmac("sha256", keys.lookup).update(value).digest("base64url");
}

// --- passwords --------------------------------------------------------------------
/** Argon2id, random 128-bit salt, pepper as the Argon2 secret (never stored in the database). */
export function hashPassword(password) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  const salt = randomBytes(16);
  const { memory: m, passes: t, parallelism: p } = PASSWORD_KDF;
  const hash = argon2Sync("argon2id", { message: password, nonce: salt, secret: keys.pepper, tagLength: 32, ...PASSWORD_KDF });
  return `$argon2id$v=19$m=${m},t=${t},p=${p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password, stored) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/.exec(stored ?? "");
  if (!m) return false;
  const expected = Buffer.from(m[5], "base64url");
  const got = argon2Sync("argon2id", {
    message: password,
    nonce: Buffer.from(m[4], "base64url"),
    secret: keys.pepper,
    tagLength: expected.length,
    memory: +m[1],
    passes: +m[2],
    parallelism: +m[3],
  });
  return timingSafeEqual(got, expected);
}

// --- audit trail ------------------------------------------------------------------
// Append-only (SQL triggers) and chained: each entry's HMAC covers its content and the previous
// HMAC, so editing, removing or reordering an entry breaks the chain from there on.
// ponytail: removing the newest entries is not detected; anchor the head outside if that matters.
const AUDIT_FIELDS = ["id", "at", "actor_id", "actor", "ip", "user_agent", "action", "target", "outcome", "details"];
const chain = (prev, row) => createHmac("sha256", keys.audit).update(prev).update("\n").update(JSON.stringify(AUDIT_FIELDS.map((f) => row[f] ?? null))).digest("base64url");

/** @param {import("better-sqlite3-multiple-ciphers").Database} db */
export function appendAudit(db, e) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  db.transaction(() => {
    const last = db.prepare("SELECT id, hash FROM audit ORDER BY id DESC LIMIT 1").get() ?? anchorOf(db);
    const row = {
      id: (last?.id ?? 0) + 1,
      at: e.at ?? Date.now(),
      actor_id: e.actorId ?? null,
      actor: e.actor ?? null,
      ip: e.ip ?? null,
      user_agent: e.userAgent ? String(e.userAgent).slice(0, 300) : null,
      action: e.action,
      target: e.target ?? null,
      outcome: e.outcome ?? "ok",
      details: JSON.stringify(e.details ?? {}),
    };
    row.hash = chain(last?.hash ?? "", row);
    db.prepare(`INSERT INTO audit (${AUDIT_FIELDS.join(", ")}, hash) VALUES (${AUDIT_FIELDS.map(() => "?").join(", ")}, ?)`).run(
      ...AUDIT_FIELDS.map((f) => row[f]),
      row.hash
    );
  }).immediate();
}

const anchorOf = (db) => db.prepare("SELECT last_id AS id, hash FROM audit_anchor WHERE id = 1").get();

/** Streams the trail kept since the last purge (constant memory). The anchor must match the
 *  latest audit.purge entry, itself chained: moving the anchor by hand is detected. */
export function verifyAudit(db) {
  const anchor = anchorOf(db);
  let prev = anchor?.hash ?? "";
  let id = anchor?.id ?? 0;
  let count = 0;
  let purgedTo = 0;
  for (const row of db.prepare("SELECT * FROM audit ORDER BY id").iterate()) {
    if (row.id !== id + 1 || chain(prev, row) !== row.hash) return { ok: false, count, brokenAt: row.id };
    if (row.action === "audit.purge") purgedTo = JSON.parse(row.details).lastId;
    prev = row.hash;
    id = row.id;
    count += 1;
  }
  if ((anchor?.id ?? 0) !== purgedTo) return { ok: false, count, brokenAt: (anchor?.id ?? 0) + 1 };
  return { ok: true, count, brokenAt: null };
}

/** Deletes the entries older than `before` (ms). The purge is traced first, chained to the
 *  newest entry, so the head is never deleted. Returns the number of entries removed. */
export function purgeAudit(db, before) {
  if (!keys) throw new VaultError("sealed", "the hub is sealed");
  const last = db.prepare("SELECT id, hash FROM audit WHERE at < ? ORDER BY id DESC LIMIT 1").get(before);
  if (!last) return 0;
  const from = db.prepare("SELECT MIN(id) AS id FROM audit").get().id;
  db.transaction(() => {
    appendAudit(db, { action: "audit.purge", actor: "system", details: { lastId: last.id, before: new Date(before).toISOString() } });
    db.prepare("INSERT INTO audit_anchor (id, last_id, hash) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET last_id = excluded.last_id, hash = excluded.hash").run(last.id, last.hash);
    db.prepare("DELETE FROM audit WHERE id <= ?").run(last.id);
  }).immediate();
  return last.id - from + 1;
}
