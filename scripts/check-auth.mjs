// Checks the auth policy (project rules, "Sécurité") against a FRESH hub (admin / admin, never changed).
//   node scripts/check-auth.mjs http://127.0.0.1:3999
// Leaves the hub with throwaway accounts and passwords: run it on a test instance only.
import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://127.0.0.1:3000";

/** A browser-like client: one cookie jar, the CSRF token from login/me. */
function client() {
  let cookie = "";
  let csrf = "";
  return async (method, path, body) => {
    const headers = { "Content-Type": "application/json", Cookie: cookie };
    if (csrf && method !== "GET") headers["X-CSRF-Token"] = csrf;
    const res = await fetch(`${base}/api${path}`, { method, headers, body: body && JSON.stringify(body), redirect: "manual" });
    const set = res.headers.getSetCookie().find((c) => c.startsWith("hub_session="));
    if (set) cookie = set.split(";")[0];
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (data?.csrfToken) csrf = data.csrfToken;
    return { status: res.status, data, code: data?.error?.code, dropCsrf: () => (csrf = "") };
  };
}

const step = (name) => console.log(`ok  ${name}`);
const admin = client();
const ADMIN_PW = "check-admin-pass-1";

let r = await fetch(`${base}/api/auth/register/`, { method: "POST" });
assert.equal(r.status, 404);
step("no self-registration route");

r = await admin("POST", "/auth/login/", { username: "admin", password: "wrong" });
assert.equal(r.code, "invalid_credentials");
r = await admin("POST", "/auth/login/", { username: "Admin", password: "admin" });
assert.equal(r.status, 200);
assert.equal(r.data.mustChangePassword, true);
step("initial admin / admin, password change required");

r = await admin("GET", "/users/");
assert.equal(r.code, "password_change_required");
r = await admin("GET", "/rss/proxy/?url=https://example.com");
assert.equal(r.code, "password_change_required");
step("everything else refused while the password is temporary");

const noCsrf = client();
await noCsrf("POST", "/auth/login/", { username: "admin", password: "admin" });
r = await (async () => {
  const res = await noCsrf("GET", "/auth/me/");
  res.dropCsrf();
  return noCsrf("POST", "/auth/password/", { current: "admin", new: ADMIN_PW });
})();
assert.equal(r.code, "csrf_failed");
step("CSRF header required");

for (const weak of ["admin", "Admin", "short"]) {
  r = await admin("POST", "/auth/password/", { current: "admin", new: weak });
  assert.equal(r.code, "weak_password", weak);
}
r = await admin("POST", "/auth/password/", { current: "admin", new: ADMIN_PW });
assert.equal(r.status, 204);
r = await noCsrf("GET", "/auth/me/");
assert.equal(r.status, 401);
step("password policy; changing it closes the other sessions");

r = await admin("POST", "/users/", { username: "bob", role: "viewer", password: "short" });
assert.equal(r.code, "weak_password");
r = await admin("POST", "/users/", { username: "bob", role: "viewer", password: "temp-pass-bob-1" });
assert.equal(r.status, 201);
assert.equal(r.data.mustChangePassword, true);
r = await admin("POST", "/users/", { username: "bob", role: "viewer", password: "temp-pass-bob-1" });
assert.equal(r.code, "username_taken");
r = await admin("POST", "/users/", { username: "mail1", role: "viewer", password: "temp-pass-m-1", email: "m@example.com" });
await admin("DELETE", `/users/${(await admin("POST", "/users/", { username: "mail3", role: "viewer", password: "temp-pass-m-3" })).data.id}/`);
const mail1 = r.data.id;
r = await admin("POST", "/users/", { username: "mail2", role: "viewer", password: "temp-pass-m-2", email: "M@example.com" });
assert.equal(r.code, "email_taken");
await admin("DELETE", `/users/${mail1}/`);
step("admin creates an account with a temporary password");

const me = (await admin("GET", "/auth/me/")).data;
r = await admin("DELETE", `/users/${me.id}/`);
assert.equal(r.code, "self_delete");
r = await admin("PATCH", `/users/${me.id}/`, { role: "viewer" });
assert.equal(r.code, "last_admin");
r = await admin("PATCH", `/users/${me.id}/`, { disabled: true });
assert.equal(r.code, "last_admin");
step("never zero active admin, no self-deletion");

const bob = client();
r = await bob("POST", "/auth/login/", { username: "bob", password: "temp-pass-bob-1" });
assert.equal(r.data.mustChangePassword, true);
r = await bob("POST", "/auth/password/", { current: "temp-pass-bob-1", new: "bob-own-pass-1" });
assert.equal(r.status, 204);
r = await bob("GET", "/users/");
assert.equal(r.code, "forbidden");
r = await bob("POST", "/users/", { username: "eve", role: "admin", password: "temp-pass-eve-1" });
assert.equal(r.code, "forbidden");
step("viewer cannot list nor create accounts");

// Organisations and sites (PLAN.md lot A): viewer reads, operator edits sites and diagrams, admin the rest.
r = await client()("GET", "/orgs/");
assert.equal(r.status, 401);
r = await bob("GET", "/orgs/");
assert.deepEqual(r.data.map((o) => o.slug), ["hivora"], "demo organisation");
r = await bob("GET", "/orgs/hivora/sites/siege/diagram/");
assert.equal(r.data.version, 0);
for (const [method, path, body] of [
  ["POST", "/orgs/", { name: "Viewer Org" }],
  ["POST", "/orgs/hivora/sites/", { name: "Viewer Site" }],
  ["PATCH", "/orgs/hivora/sites/siege/", { status: "retired" }],
  ["PUT", "/orgs/hivora/sites/siege/diagram/", { scene: '{"elements":[]}', version: 0 }],
]) {
  r = await bob(method, path, body);
  assert.equal(r.code, "forbidden", `viewer ${method} ${path}`);
}
await admin("POST", "/users/", { username: "olga", role: "operator", password: "temp-pass-olga-1" });
const olga = client();
await olga("POST", "/auth/login/", { username: "olga", password: "temp-pass-olga-1" });
await olga("POST", "/auth/password/", { current: "temp-pass-olga-1", new: "olga-own-pass-1" });
r = await olga("POST", "/orgs/", { name: "Operator Org" });
assert.equal(r.code, "forbidden");
r = await olga("POST", "/orgs/hivora/sites/", { name: "Agence Lyon", address: "Lyon" });
assert.equal(r.status, 201);
assert.equal(r.data.slug, "agence-lyon");
r = await olga("PATCH", "/orgs/hivora/sites/agence-lyon/", { status: "planned" });
assert.equal(r.data.status, "planned");
r = await olga("PUT", "/orgs/hivora/sites/agence-lyon/diagram/", { scene: '{"elements":[]}', version: 0 });
assert.equal(r.data.version, 1);
r = await olga("PUT", "/orgs/hivora/sites/agence-lyon/diagram/", { scene: '{"elements":[]}', version: 0 });
assert.equal(r.code, "version_conflict");
r = await olga("DELETE", "/orgs/hivora/sites/agence-lyon/");
assert.equal(r.code, "forbidden");
r = await bob("POST", "/orgs/hivora/sites/agence-lyon/devices/", { name: "sw-01" });
assert.equal(r.code, "forbidden", "viewer creates no device");
r = await olga("POST", "/orgs/hivora/sites/agence-lyon/devices/", { name: "sw-01", vendor: "Cisco", secrets: { username: "netadmin", password: "Dev1ce-pass" } });
assert.equal(r.status, 201);
const dev = r.data.id;
assert.equal(JSON.stringify(r.data).includes("Dev1ce-pass"), false, "secret never returned on create");
r = await bob("GET", "/orgs/hivora/sites/agence-lyon/devices/");
assert.deepEqual([r.data.total, r.data.items[0].hasSecrets, JSON.stringify(r.data).includes("netadmin")], [1, true, false]);
r = await bob("POST", `/orgs/hivora/sites/agence-lyon/devices/${dev}/secrets/`);
assert.equal(r.code, "forbidden", "viewer reveals nothing");
r = await olga("POST", `/orgs/hivora/sites/agence-lyon/devices/${dev}/secrets/`);
assert.deepEqual(r.data, { username: "netadmin", password: "Dev1ce-pass" });
r = await bob("GET", "/devices/vendors/");
assert.deepEqual(r.data.map((v) => [v.vendor, v.devices]), [["Cisco", 1]]);
r = await admin("DELETE", "/orgs/hivora/sites/agence-lyon/");
assert.equal(r.code, "site_not_empty");
r = await olga("DELETE", `/orgs/hivora/sites/agence-lyon/devices/${dev}/`);
assert.equal(r.status, 204);
r = await admin("DELETE", "/orgs/hivora/");
assert.equal(r.code, "org_not_empty");
r = await admin("DELETE", "/orgs/hivora/sites/agence-lyon/");
assert.equal(r.status, 204);
r = await admin("GET", "/orgs/hivora/sites/agence-lyon/");
assert.equal(r.code, "not_found");
const entries = (await admin("GET", "/audit/")).data.entries;
assert.equal(/Dev1ce-pass|netadmin/.test(JSON.stringify(entries)), false, "no secret in the audit trail");
const trail = entries.map((e) => `${e.action}:${e.outcome}:${e.target}`);
for (const line of [`device.create:ok:device:hivora/agence-lyon/${dev}`, `device.reveal:ok:device:hivora/agence-lyon/${dev}`, `device.delete:ok:device:hivora/agence-lyon/${dev}`, "site.delete:failed:site:hivora/agence-lyon", "site.create:ok:site:hivora/agence-lyon", "site.diagram_save:ok:site:hivora/agence-lyon", "site.diagram_save:failed:site:hivora/agence-lyon", "org.delete:failed:org:hivora", "site.delete:ok:site:hivora/agence-lyon"]) {
  assert.ok(trail.includes(line), `audit ${line}`);
}
step("organisations, sites and devices: roles enforced, version conflict, secrets sealed and revealed by operators only, all traced");

for (const url of ["http://127.0.0.1:8080/api/health/", "http://169.254.169.254/latest/meta-data/", "http://192.168.1.1/", "http://localhost:8080/", "http://[::1]:8080/", "http://2130706433:8080/", "http://[::ffff:127.0.0.1]:8080/"]) {
  r = await bob("GET", `/rss/proxy/?url=${encodeURIComponent(url)}`);
  assert.deepEqual([r.status, /not allowed/.test(r.data.error.message)], [502, true], `internal address refused: ${url}`);
}
step("RSS: internal addresses refused");
r = await client()("POST", "/auth/login/", { username: "bob", password: "bob-own-pass-1", pad: "x".repeat(2 * 1024 * 1024) });
assert.equal(r.code, "invalid_credentials", "oversized body not read");
{
  const h = (await fetch(`${base}/login/`)).headers;
  assert.ok(h.get("content-security-policy").includes("frame-ancestors 'none'") && h.get("x-frame-options") === "DENY" && h.get("x-content-type-options") === "nosniff");
}
step("oversized bodies not read, security headers");

const bobId = r && (await admin("GET", "/users/")).data.find((u) => u.username === "bob").id;
await admin("PATCH", `/users/${bobId}/`, { disabled: true });
r = await bob("GET", "/auth/me/");
assert.equal(r.status, 401);
r = await client()("POST", "/auth/login/", { username: "bob", password: "bob-own-pass-1" });
assert.equal(r.code, "invalid_credentials");
await admin("PATCH", `/users/${bobId}/`, { disabled: false });
r = await client()("POST", "/auth/login/", { username: "bob", password: "bob-own-pass-1" });
assert.equal(r.status, 200, "re-enabled account logs in"); // a success also clears this client's failures
step("disabling an account ends its sessions and blocks login");

const attacker = client();
for (let i = 0; i < 5; i++) {
  r = await attacker("POST", "/auth/login/", { username: "nobody", password: `wrong-${i}` });
  assert.equal(r.code, "invalid_credentials");
}
r = await attacker("POST", "/auth/login/", { username: "nobody", password: "wrong-again" });
assert.equal(r.code, "too_many_attempts");
r = await client()("POST", "/auth/login/", { username: "bob", password: "bob-own-pass-1" });
assert.equal(r.code, "too_many_attempts", "the same client is throttled on every account");
step("5 failures, then that account name and that client address are throttled");

r = await admin("DELETE", `/users/${bobId}/`);
assert.equal(r.status, 204);
r = await admin("POST", "/auth/logout/");
assert.equal(r.status, 204);
r = await admin("GET", "/auth/me/");
assert.equal(r.status, 401);
step("delete account, logout");

console.log("check-auth: ok");
