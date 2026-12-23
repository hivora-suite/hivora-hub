// The server's encrypted database (lib/server/vault.mjs): accounts, sessions, audit trail.
import type { Database } from "better-sqlite3-multiple-ciphers";
import { DEFAULT_ADMIN } from "./schema.mjs";
import { seedDemo } from "./orgs.mjs";
import { SEALED, VaultError, appendAudit, hashPassword, openDatabase, purgeAudit, unlockFromFile, unlocked } from "./vault.mjs";

let conn: Database | null = null;

/** Opened on first use (`next build` imports routes without data). Sealed mode: throws until unlocked. */
export function db(): Database {
  if (conn) return conn;
  if (!unlocked()) {
    if (SEALED) throw new VaultError("sealed", "the hub is sealed");
    unlockFromFile();
  }
  conn = openDatabase();
  ensureInitialAdmin(conn);
  if (seedDemo(conn)) appendAudit(conn, { action: "org.create", actor: "system", target: "org:hivora", details: { demo: true } });
  appendAudit(conn, { action: "service.unlocked", actor: "system", details: { mode: SEALED ? "sealed" : "file" } });
  purgeOldAudit(conn);
  setInterval(() => purgeOldAudit(conn!), 24 * 3600_000).unref();
  return conn;
}

/** Keeps the current month and the 3 before it: checked daily, so entries go once a month (on the 1st). */
function purgeOldAudit(c: Database) {
  const now = new Date();
  const removed = purgeAudit(c, new Date(now.getFullYear(), now.getMonth() - 3, 1).getTime());
  if (removed) c.exec("VACUUM"); // give the space back to the disk
}

/** First start: admin / admin, password change required. `hivora-hub bootstrap` replaces it. */
function ensureInitialAdmin(c: Database) {
  if ((c.prepare("SELECT COUNT(*) AS n FROM user").get() as { n: number }).n) return;
  c.prepare(
    "INSERT INTO user (username, password_hash, role, must_change_password, created_at) VALUES (?, ?, 'admin', 1, ?)"
  ).run(DEFAULT_ADMIN, hashPassword(DEFAULT_ADMIN), Date.now());
  appendAudit(c, { action: "user.create", actor: "system", target: `user:${DEFAULT_ADMIN}`, details: { role: "admin", initial: true } });
  console.warn("initial account created: admin / admin (password change required)");
}
