// Checks the encrypted storage (lib/server/vault.mjs) and the CLI on throwaway data:
// node scripts/check-vault.mjs   (no server needed; prints "check-vault: ok" or exits 1)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { argon2Sync, randomBytes } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3-multiple-ciphers";

const root = mkdtempSync(join(tmpdir(), "hub-vault-"));
const data = join(root, "data");
const keyFile = join(root, "master_key");
writeFileSync(keyFile, randomBytes(32).toString("base64"), { mode: 0o600 });
process.env.HIVORA_HUB_DB = join(data, "hub.db");
process.env.HIVORA_HUB_KEY_FILE = keyFile;
const vault = await import("../lib/server/vault.mjs");
const step = (name) => console.log(`- ${name}`);
const throwsCode = (fn, code) => assert.throws(fn, (e) => e.code === code || new RegExp(code).test(e.message));

step("the master key is refused inside the data volume");
const inside = join(data, "master_key");
execFileSync("mkdir", ["-p", data]);
copyFileSync(keyFile, inside);
throwsCode(() => vault.fileRootKey(inside), "key_file");

step("first start: keyring created, database encrypted on disk");
vault.unlockFromFile();
const db = vault.openDatabase();
db.prepare("INSERT INTO user (username, password_hash, role, created_at) VALUES ('marker-user-xyz', ?, 'admin', 0)").run(vault.hashPassword("correct horse battery"));
db.pragma("wal_checkpoint(TRUNCATE)");
const raw = readFileSync(join(data, "hub.db"));
assert.ok(!raw.includes("marker-user-xyz"), "username readable on disk");
assert.notEqual(raw.subarray(0, 15).toString(), "SQLite format 3", "plain SQLite header");
const ring = readFileSync(join(data, "keyring.json"), "utf8");
assert.ok(!ring.includes(readFileSync(keyFile, "utf8").trim()), "root key in the keyring");

step("the database does not open without the key, nor with another one");
assert.throws(() => new Database(join(data, "hub.db")).prepare("SELECT * FROM user").all());
throwsCode(() => vault.unlock(randomBytes(32)), "bad_key");

step("field sealing: AES-256-GCM, bound to its place, fresh nonce");
const s1 = vault.seal("snmp-community-secret", "device:1:snmp");
assert.notEqual(s1, vault.seal("snmp-community-secret", "device:1:snmp"));
assert.equal(vault.open(s1, "device:1:snmp"), "snmp-community-secret");
assert.throws(() => vault.open(s1, "device:2:snmp"), "copied to another place");
const flipped = Buffer.from(s1, "base64");
flipped[flipped.length - 1] ^= 1;
assert.throws(() => vault.open(flipped.toString("base64"), "device:1:snmp"), "tampered ciphertext");

step("passwords: Argon2id, 128-bit salt, pepper required");
const h = vault.hashPassword("correct horse battery");
assert.match(h, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
assert.notEqual(h, vault.hashPassword("correct horse battery"), "salt not random");
assert.ok(vault.verifyPassword("correct horse battery", h));
assert.ok(!vault.verifyPassword("correct horse batterY", h));
const [, , , , salt, tag] = h.split("$");
const noPepper = argon2Sync("argon2id", { message: "correct horse battery", nonce: Buffer.from(salt, "base64url"), tagLength: 32, memory: 19456, passes: 2, parallelism: 1 });
assert.notEqual(noPepper.toString("base64url"), tag, "hash computable without the pepper");

step("audit trail: append-only, chained; an edit is detected");
for (const action of ["auth.login", "auth.logout", "user.create"]) vault.appendAudit(db, { actor: "check", action });
assert.equal(vault.verifyAudit(db).ok, true);

step("audit purge: old entries go, the chain still verifies from the anchor, a moved anchor is detected");
assert.equal(vault.purgeAudit(db, Date.now() + 1), 3);
assert.deepEqual(db.prepare("SELECT id, action FROM audit").all(), [{ id: 4, action: "audit.purge" }]);
assert.deepEqual(vault.verifyAudit(db), { ok: true, count: 1, brokenAt: null });
assert.equal(vault.purgeAudit(db, 0), 0, "nothing that old");
assert.throws(() => db.prepare("DELETE FROM audit WHERE id = 4").run(), /append-only/);
assert.throws(() => db.prepare("UPDATE audit_anchor SET last_id = 1").run(), /forward/);
for (const action of ["auth.login", "auth.logout"]) vault.appendAudit(db, { actor: "check", action });
assert.equal(vault.verifyAudit(db).ok, true);
db.exec("SAVEPOINT forged");
const h4 = db.prepare("SELECT hash FROM audit WHERE id = 4").get().hash;
db.prepare("UPDATE audit_anchor SET last_id = 4, hash = ?").run(h4);
db.prepare("DELETE FROM audit WHERE id = 4").run();
assert.equal(vault.verifyAudit(db).ok, false, "purge entry deleted by hand, undetected");
db.exec("ROLLBACK TO forged; RELEASE forged");
assert.equal(vault.verifyAudit(db).ok, true);

assert.throws(() => db.prepare("UPDATE audit SET actor = 'mallory' WHERE id = 5").run(), /append-only/);
db.exec("DROP TRIGGER audit_no_update");
db.prepare("UPDATE audit SET actor = 'mallory' WHERE id = 5").run();
const broken = vault.verifyAudit(db);
assert.equal(broken.ok, false);
assert.equal(broken.brokenAt, 5);
db.close();

step("a modified page is detected (HMAC-SHA512)");
const file = join(data, "hub.db");
const pages = readFileSync(file);
pages[4096 + 200] ^= 0xff; // inside page 2
writeFileSync(file, pages);
assert.throws(() => {
  const d = vault.openDatabase();
  for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) d.prepare(`SELECT * FROM "${name}"`).all();
}, "tampered page accepted");

// --- CLI, file mode --------------------------------------------------------------
const cli = (args, { env = {}, input = "" } = {}) =>
  execFileSync("node", ["scripts/cli.mjs", ...args], { env: { ...process.env, HIVORA_HUB_DB: join(root, "cli", "hub.db"), ...env }, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const kv = (out) => Object.fromEntries(out.trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));

step("CLI: bootstrap, audit-verify, encrypted backup");
const boot = kv(cli(["bootstrap"]));
assert.equal(boot.USERNAME, "admin");
assert.match(boot.PASSWORD, /^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
assert.equal(kv(cli(["audit-verify"])).AUDIT, "ok");
const backup = kv(cli(["backup"])).BACKUP;
assert.deepEqual(readdirSync(backup).sort(), ["hub.db", "keyring.json"]);
const backupRaw = readFileSync(join(backup, "hub.db"));
assert.notEqual(backupRaw.subarray(0, 15).toString(), "SQLite format 3", "backup in clear");
assert.ok(!backupRaw.includes("cli.bootstrap"), "backup readable");

step("CLI: key rotation (old key refused, new key works, data kept)");
const newKey = randomBytes(32).toString("base64");
cli(["rotate-key"], { input: `${newKey}\n` });
assert.throws(() => cli(["audit-verify"]), "old key still opens the hub");
const newKeyFile = join(root, "master_key_2");
writeFileSync(newKeyFile, newKey, { mode: 0o600 });
assert.equal(kv(cli(["audit-verify"], { env: { HIVORA_HUB_KEY_FILE: newKeyFile } })).AUDIT, "ok");

// --- CLI, sealed mode ------------------------------------------------------------
step("sealed mode: passphrase set once, wrong passphrase refused");
const sealed = { HIVORA_HUB_SEALED: "1", HIVORA_HUB_DB: join(root, "sealed", "hub.db") };
const pass = "une phrase de passe longue et unique";
assert.throws(() => cli(["init-sealed"], { env: sealed, input: "trop courte\ntrop courte\n" }));
cli(["init-sealed"], { env: sealed, input: `${pass}\n${pass}\n` });
assert.throws(() => cli(["init-sealed"], { env: sealed, input: `${pass}\n${pass}\n` }), "initialized twice");
assert.throws(() => cli(["bootstrap"], { env: sealed, input: "mauvaise phrase de passe ici\n" }));
assert.equal(kv(cli(["bootstrap"], { env: sealed, input: `${pass}\n` })).USERNAME, "admin");
assert.ok(!readFileSync(join(root, "sealed", "keyring.json"), "utf8").includes(pass), "passphrase stored");

rmSync(root, { recursive: true, force: true });
console.log("check-vault: ok");
