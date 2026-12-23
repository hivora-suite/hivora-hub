// Devices of a site (PLAN.md lot B): plain functions over a database handle, shared by the API
// routes and scripts/check-orgs.mjs. Secrets (credentials, SNMP community, sensitive notes) are
// one JSON value sealed with the organisation's key, bound to the device; never listed.
import { isIP } from "node:net";
import { OrgError, SITE_STATUSES, orgKeyOf, taken, text } from "./orgs.mjs";
import { openForOrg, sealForOrg } from "./vault.mjs";
import { MAX_U, checkPlacement, int } from "./racks.mjs";

export const DEVICE_ROLES = ["router", "switch", "firewall", "server", "vm", "access-point", "load-balancer", "storage", "workstation", "printer", "other"];
export const SECRET_FIELDS = ["username", "password", "snmpCommunity", "enablePassword", "notes"];
export const PAGE_SIZE = 200;

const out = (d) => ({
  id: d.id,
  name: d.name,
  role: d.role,
  vendor: d.vendor,
  model: d.model,
  serial: d.serial,
  osVersion: d.os_version,
  mgmtIp: d.mgmt_ip,
  status: d.status,
  notes: d.notes,
  hasSecrets: d.secrets !== null,
  rackId: d.rack_id ?? null,
  rackU: d.rack_u ?? null,
  uHeight: d.u_height ?? 1,
  createdAt: d.created_at,
  updatedAt: d.updated_at,
});
const COLUMNS = "id, name, role, vendor, model, serial, os_version, mgmt_ip, status, notes, secrets IS NOT NULL AS has_secrets, rack_id, rack_u, u_height, created_at, updated_at";
const shown = (d) => ({ ...out({ ...d, secrets: d.has_secrets ? "" : null }) });

/** A page of the site's devices (name order), optionally matching `q`; with the total. */
export function listDevices(db, siteId, { q = "", offset = 0 } = {}) {
  const like = `%${String(q).slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`;
  const where = "site_id = ? AND (? = '' OR name LIKE ? ESCAPE '\\' OR vendor LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\' OR mgmt_ip LIKE ? ESCAPE '\\' OR serial LIKE ? ESCAPE '\\')";
  const args = [siteId, String(q), like, like, like, like, like];
  const off = Math.max(0, Math.floor(Number(offset)) || 0);
  return {
    items: db.prepare(`SELECT ${COLUMNS} FROM device WHERE ${where} ORDER BY name LIMIT ${PAGE_SIZE} OFFSET ?`).all(...args, off).map(shown),
    total: db.prepare(`SELECT COUNT(*) AS n FROM device WHERE ${where}`).get(...args).n,
  };
}

/** The row (secrets still sealed), or 404. */
function row(db, siteId, id) {
  const d = db.prepare("SELECT * FROM device WHERE site_id = ? AND id = ?").get(siteId, Number(id));
  if (!d) throw new OrgError(404, "not_found", "no such device");
  return d;
}

function oneOf(v, list, field, fallback) {
  if (v === undefined) return fallback;
  if (!list.includes(v)) throw new OrgError(400, "invalid_field", `${field}: one of ${list.join(", ")}`);
  return v;
}
function ip(v, fallback) {
  if (v === undefined) return fallback;
  const t = text(v, 64, "mgmtIp");
  if (t && !isIP(t)) throw new OrgError(400, "invalid_field", "mgmtIp: an IPv4 or IPv6 address");
  return t;
}

/** Plain fields from a request body, each kept from `d` when absent. */
const fields = (b, d = {}) => ({
  name: b.name === undefined ? d.name : text(b.name, 100, "name", true),
  role: oneOf(b.role, DEVICE_ROLES, "role", d.role ?? "other"),
  vendor: b.vendor === undefined ? (d.vendor ?? "") : text(b.vendor, 100, "vendor"),
  model: b.model === undefined ? (d.model ?? "") : text(b.model, 100, "model"),
  serial: b.serial === undefined ? (d.serial ?? "") : text(b.serial, 100, "serial"),
  os_version: b.osVersion === undefined ? (d.os_version ?? "") : text(b.osVersion, 100, "osVersion"),
  mgmt_ip: ip(b.mgmtIp, d.mgmt_ip ?? ""),
  status: oneOf(b.status, SITE_STATUSES, "status", d.status ?? "active"),
  notes: b.notes === undefined ? (d.notes ?? "") : text(b.notes, 2000, "notes"),
  ...placement(b, d),
});

/** Rack place: `rackId: null` takes the device out of its rack; checked against the rack by checkPlacement. */
function placement(b, d) {
  const rack_id = b.rackId === undefined ? (d.rack_id ?? null) : b.rackId === null ? null : int(b.rackId, 1, Number.MAX_SAFE_INTEGER, "rackId");
  const u_height = b.uHeight === undefined ? (d.u_height ?? 1) : int(b.uHeight, 1, MAX_U, "uHeight");
  const rack_u = rack_id === null ? null : b.rackU === undefined ? (d.rack_u ?? null) : int(b.rackU, 1, MAX_U, "rackU");
  return { rack_id, rack_u, u_height };
}

/** The secrets object to seal, or null to clear them. Only known fields, each 500 characters at most. */
function secretsOf(v) {
  if (v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new OrgError(400, "invalid_field", "secrets: an object");
  const s = {};
  for (const [k, x] of Object.entries(v)) {
    if (!SECRET_FIELDS.includes(k)) throw new OrgError(400, "invalid_field", `secrets: fields ${SECRET_FIELDS.join(", ")}`);
    if (x === "" || x === undefined) continue;
    if (typeof x !== "string" || x.length > 500) throw new OrgError(400, "invalid_field", `secrets.${k}: text, 500 characters at most`);
    s[k] = x;
  }
  return Object.keys(s).length ? s : null;
}

const sealSecrets = (db, orgId, id, s) => (s ? sealForOrg(orgKeyOf(db, orgId), orgId, JSON.stringify(s), `device:${id}:secrets`) : null);

const write = (db, orgId, siteId, id, f, b) => {
  const now = Date.now();
  checkPlacement(db, siteId, id, f);
  db.prepare("UPDATE device SET name = ?, role = ?, vendor = ?, model = ?, serial = ?, os_version = ?, mgmt_ip = ?, status = ?, notes = ?, rack_id = ?, rack_u = ?, u_height = ?, updated_at = ? WHERE id = ?").run(
    f.name, f.role, f.vendor, f.model, f.serial, f.os_version, f.mgmt_ip, f.status, f.notes, f.rack_id, f.rack_u, f.u_height, now, id
  );
  if (b.secrets !== undefined) db.prepare("UPDATE device SET secrets = ? WHERE id = ?").run(sealSecrets(db, orgId, id, secretsOf(b.secrets)), id);
  db.prepare("UPDATE site SET updated_at = ? WHERE id = ?").run(now, siteId);
};

/** @param {Record<string, unknown>} b (request body, checked here) */
export function createDevice(db, orgId, siteId, b) {
  const f = fields(b);
  if (!f.name) throw new OrgError(400, "invalid_field", "name: required");
  return db.transaction(() => {
    let id;
    try {
      id = db.prepare("INSERT INTO device (site_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run(siteId, f.name, Date.now(), Date.now()).lastInsertRowid;
    } catch (e) {
      if (taken(e)) throw new OrgError(409, "name_taken", "a device with this name exists on this site");
      throw e;
    }
    write(db, orgId, siteId, Number(id), f, b);
    return out(row(db, siteId, id));
  })();
}

/** @param {Record<string, unknown>} b (request body, checked here; `secrets` replaces them, null clears) */
export function updateDevice(db, orgId, siteId, id, b) {
  const d = row(db, siteId, id);
  return db.transaction(() => {
    try {
      write(db, orgId, siteId, d.id, fields(b, d), b);
    } catch (e) {
      if (taken(e)) throw new OrgError(409, "name_taken", "a device with this name exists on this site");
      throw e;
    }
    return out(row(db, siteId, d.id));
  })();
}

export function deleteDevice(db, siteId, id) {
  db.prepare("DELETE FROM device WHERE id = ?").run(row(db, siteId, id).id);
}

/** The device's secrets in clear (the caller traces the reveal); {} when none. */
export function revealSecrets(db, orgId, siteId, id) {
  const d = row(db, siteId, id);
  return d.secrets ? JSON.parse(openForOrg(orgKeyOf(db, orgId), orgId, d.secrets, `device:${d.id}:secrets`)) : {};
}

/** Devices per vendor, model and software version across all organisations (crossing with "Failles",
 *  lib/vulns/versions.ts): aggregates only, 500 groups at most. */
export function vendorInventory(db) {
  return db
    .prepare(
      `SELECT MIN(d.vendor) AS vendor, MIN(d.model) AS model, MIN(d.os_version) AS os_version, COUNT(*) AS devices, GROUP_CONCAT(DISTINCT o.slug || '/' || s.slug) AS sites
       FROM device d JOIN site s ON s.id = d.site_id JOIN organization o ON o.id = s.org_id
       WHERE d.vendor <> '' AND d.status <> 'retired'
       GROUP BY d.vendor COLLATE NOCASE, d.model COLLATE NOCASE, d.os_version ORDER BY devices DESC LIMIT 500`
    )
    .all()
    .map((v) => ({ vendor: v.vendor, model: v.model, osVersion: v.os_version, devices: v.devices, sites: String(v.sites).split(",").slice(0, 50) }));
}
