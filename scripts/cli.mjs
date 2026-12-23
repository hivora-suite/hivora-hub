// `hivora-hub <command>` in the container (docker exec [-it] hivora-hub hivora-hub …), as Hivora Panel's CLI.
//   bootstrap                    the initial admin gets a random password (only while it is admin/admin)
//   reset-admin-password [user]  a new random password, to change at next login; sessions end
//   reset-totp [user]            two-factor authentication off (lost phone); sessions end
//   audit-verify                 recomputes the audit trail's HMAC chain
//   backup                       encrypted copy of the database + keyring in <data>/backups/
//   init-sealed                  sealed mode: sets the unlock passphrase (first start only)
//   rotate-key                   new root key: file mode reads the new key (base64) on stdin,
//                                sealed mode asks the new passphrase; data stays as it is
// Sealed mode (HIVORA_HUB_SEALED=1) asks the passphrase first (docker exec -it).
// Prints KEY=value lines; exit status 1 and a message on failure. Every action is audited (actor "cli").
import { randomInt } from "node:crypto";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DEFAULT_ADMIN, randomPassword } from "../lib/server/schema.mjs";
import * as vault from "../lib/server/vault.mjs";

const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
let hidden = false;
rl._writeToOutput = (s) => !hidden && process.stderr.write(s); // passphrases are not echoed
const lines = rl[Symbol.asyncIterator]();
async function ask(prompt, { secret = true } = {}) {
  process.stderr.write(prompt);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  if (process.stdin.isTTY) process.stderr.write("\n");
  return (value ?? "").trim();
}

async function newPassphrase() {
  const a = await ask("New passphrase: ");
  if (a.length < vault.MIN_PASSPHRASE_LENGTH) throw new Error(`the passphrase needs at least ${vault.MIN_PASSPHRASE_LENGTH} characters`);
  if (a !== (await ask("Again: "))) throw new Error("the passphrases differ");
  return a;
}

async function unlock() {
  if (!vault.SEALED) return vault.unlockFromFile();
  vault.unlock(vault.passphraseRootKey(await ask("Passphrase: ")));
}

const trail = (db, action, target, details) => vault.appendAudit(db, { actor: "cli", action, target, details });

function named(db, username) {
  const user = db.prepare("SELECT * FROM user WHERE username = ?").get(username);
  if (!user) throw new Error(`user not found: ${username}`);
  return user;
}

function newPassword(db, user, action) {
  const password = randomPassword(randomInt);
  db.prepare("UPDATE user SET password_hash = ?, must_change_password = 1 WHERE id = ?").run(vault.hashPassword(password), user.id);
  db.prepare("DELETE FROM session WHERE user_id = ?").run(user.id);
  trail(db, action, `user:${user.username}`, { sessionsClosed: true });
  return { USERNAME: user.username, PASSWORD: password };
}

const commands = {
  bootstrap(db) {
    const users = db.prepare("SELECT * FROM user LIMIT 2").all();
    if (users.length === 0) {
      db.prepare("INSERT INTO user (username, password_hash, role, must_change_password, created_at) VALUES (?, '!', 'admin', 1, ?)").run(DEFAULT_ADMIN, Date.now());
      return newPassword(db, named(db, DEFAULT_ADMIN), "cli.bootstrap");
    }
    const [u] = users;
    const initial = users.length === 1 && u.username === DEFAULT_ADMIN && u.must_change_password && vault.verifyPassword(DEFAULT_ADMIN, u.password_hash);
    if (!initial) throw new Error("already set up: use reset-admin-password");
    return newPassword(db, u, "cli.bootstrap");
  },
  "reset-admin-password": (db, username = DEFAULT_ADMIN) => newPassword(db, named(db, username), "cli.password_reset"),
  "reset-totp"(db, username = DEFAULT_ADMIN) {
    const user = named(db, username);
    db.prepare("UPDATE user SET totp_enabled = 0, totp_sealed = NULL, recovery_codes = '[]' WHERE id = ?").run(user.id);
    db.prepare("DELETE FROM session WHERE user_id = ?").run(user.id);
    trail(db, "cli.totp_reset", `user:${user.username}`, { sessionsClosed: true });
    return { USERNAME: user.username, TOTP: "off" };
  },
  "audit-verify"(db) {
    const r = vault.verifyAudit(db);
    trail(db, "cli.audit_verify", null, r);
    if (!r.ok) throw new Error(`audit trail broken at entry ${r.brokenAt} (${r.count} valid entries before it)`);
    return { AUDIT: "ok", ENTRIES: r.count };
  },
  backup(db) {
    const dir = join(vault.DATA_DIR, "backups", new Date().toISOString().replace(/[:.]/g, "-"));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    db.exec(`VACUUM INTO '${join(dir, "hub.db").replace(/'/g, "''")}'`); // encrypted with the same key
    copyFileSync(join(vault.DATA_DIR, "keyring.json"), join(dir, "keyring.json"));
    trail(db, "cli.backup", dir);
    return { BACKUP: dir, NOTE: "restoring needs the root key or passphrase in use when it was made" };
  },
  async "rotate-key"(db) {
    if (vault.SEALED) {
      const passphrase = await newPassphrase();
      const kdf = vault.newSealedKdf();
      vault.rewrap(vault.passphraseRootKey(passphrase, kdf), kdf);
    } else {
      const key = Buffer.from(await ask("New key (base64, 32 bytes): ", { secret: true }), "base64");
      if (key.length !== 32) throw new Error("the key must be 32 random bytes, base64 (openssl rand -base64 32)");
      vault.rewrap(key);
    }
    trail(db, "cli.rotate_key", null, { mode: vault.SEALED ? "sealed" : "file" });
    return { ROTATED: "yes", NEXT: vault.SEALED ? "use the new passphrase at next unlock" : "replace the secret file with the new key, then restart" };
  },
};

async function main(cmd, args) {
  if (cmd === "init-sealed") {
    if (!vault.SEALED) throw new Error("HIVORA_HUB_SEALED=1 is not set");
    if (vault.keyringExists()) throw new Error("already initialized: use rotate-key");
    const kdf = vault.newSealedKdf();
    vault.initKeyring(vault.passphraseRootKey(await newPassphrase(), kdf), kdf);
    const db = vault.openDatabase();
    trail(db, "cli.init_sealed", null, { kdf: kdf.params });
    return { SEALED: "initialized", NEXT: "restart the container, then unlock it from the web page" };
  }
  const run = commands[cmd];
  if (!run || args.length > (["reset-admin-password", "reset-totp"].includes(cmd) ? 1 : 0)) {
    throw new Error("usage: hivora-hub [bootstrap | reset-admin-password [user] | reset-totp [user] | audit-verify | backup | init-sealed | rotate-key]");
  }
  await unlock();
  return run(vault.openDatabase(), ...args);
}

const [cmd, ...args] = process.argv.slice(2);
try {
  const out = await main(cmd, args);
  console.log(Object.entries(out).map(([k, v]) => `${k}=${v}`).join("\n"));
  process.exit(0);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exit(1);
}
