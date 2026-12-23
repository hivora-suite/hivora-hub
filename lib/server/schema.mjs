// Schema of the encrypted database (lib/server/vault.mjs), shared by the server and the CLI.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS user (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT,
  email TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'operator', 'admin')),
  must_change_password INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  totp_sealed TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  recovery_codes TEXT NOT NULL DEFAULT '[]',
  oidc_subject TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE TABLE IF NOT EXISTS session (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON session(user_id);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor_id INTEGER,
  actor TEXT,
  ip TEXT,
  user_agent TEXT,
  action TEXT NOT NULL,
  target TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('ok', 'denied', 'failed')),
  details TEXT NOT NULL DEFAULT '{}',
  hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
CREATE INDEX IF NOT EXISTS audit_action ON audit(action);
CREATE INDEX IF NOT EXISTS audit_actor ON audit(actor);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
-- Monthly purge (vault.mjs purgeAudit): the chain restarts from the last purged entry's hash.
-- Only entries at or below the anchor can go; the anchor only moves forward.
CREATE TABLE IF NOT EXISTS audit_anchor (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_id INTEGER NOT NULL,
  hash TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_anchor_forward BEFORE UPDATE ON audit_anchor WHEN NEW.last_id <= OLD.last_id BEGIN SELECT RAISE(ABORT, 'audit anchor only moves forward'); END;
CREATE TRIGGER IF NOT EXISTS audit_anchor_no_delete BEFORE DELETE ON audit_anchor BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
DROP TRIGGER IF EXISTS audit_no_delete;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit WHEN OLD.id > COALESCE((SELECT last_id FROM audit_anchor), 0) BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
-- Organisations and sites (PLAN.md lot A, lib/server/orgs.mjs). Slugs name them in URLs and never change.
CREATE TABLE IF NOT EXISTS organization (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS site (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES organization(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'planned', 'retired')),
  address TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (org_id, slug)
);
CREATE TABLE IF NOT EXISTS device (
  id INTEGER PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES site(id) ON DELETE RESTRICT,
  name TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL DEFAULT 'other',
  vendor TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial TEXT NOT NULL DEFAULT '',
  os_version TEXT NOT NULL DEFAULT '',
  mgmt_ip TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'planned', 'retired')),
  notes TEXT NOT NULL DEFAULT '',
  secrets TEXT, -- sealed JSON (organisation key, AAD device:<id>:secrets), never listed
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, name)
);
CREATE INDEX IF NOT EXISTS device_vendor ON device (vendor COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS rack (
  id INTEGER PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES site(id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  height INTEGER NOT NULL DEFAULT 42 CHECK (height BETWEEN 1 AND 60),
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, name)
);
CREATE TABLE IF NOT EXISTS site_diagram (
  site_id INTEGER PRIMARY KEY REFERENCES site(id) ON DELETE CASCADE,
  scene TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
-- Past versions of a site's diagram (orgs.mjs saveDiagram): at most one per HISTORY_GAP, HISTORY_KEEP per site.
CREATE TABLE IF NOT EXISTS site_diagram_history (
  site_id INTEGER NOT NULL REFERENCES site(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  scene TEXT NOT NULL,
  elements INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (site_id, version)
);
`;

/** Columns added after a database was created (CREATE TABLE IF NOT EXISTS does not add them). */
const ADDED_COLUMNS = [
  ["user", "display_name", "TEXT"],
  ["user", "totp_last_step", "INTEGER"], // last TOTP code accepted (30 s step): never twice, even after a restart
  ["organization", "wrapped_key", "TEXT"], // lib/server/vault.mjs newOrgKey
  // Lot B2: a device's place in a rack of its site (lowest U it fills, and how many U).
  ["device", "rack_id", "INTEGER REFERENCES rack(id) ON DELETE SET NULL"],
  ["device", "rack_u", "INTEGER"],
  ["device", "u_height", "INTEGER NOT NULL DEFAULT 1"],
];
export function migrate(db) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    if (!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS device_rack ON device (rack_id)");
}

export const DEFAULT_ADMIN = "admin";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i: read from a terminal

/** 20 random characters in groups of 5 (kq7mz-x3wpt-…), about 99 bits. */
export function randomPassword(randomInt) {
  const chars = Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return chars.match(/.{5}/g).join("-");
}
