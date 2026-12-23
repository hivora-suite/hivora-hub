// Organisations, sites and their diagram (PLAN.md lot A): plain functions over a database
// handle, shared by the API routes and scripts/check-orgs.mjs.
import { newOrgKey } from "./vault.mjs";

export class OrgError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const SITE_STATUSES = ["active", "planned", "retired"];
export const MAX_SCENE_BYTES = 5 * 1024 * 1024; // RAM sobriety: one scene in memory at a time, bounded
// Diagram history: autosave writes often, so a past version is kept at most every HISTORY_GAP
// (and on a change of author, and before a restore); HISTORY_KEEP per site, oldest dropped.
export const HISTORY_GAP = 5 * 60 * 1000;
export const HISTORY_KEEP = 50;

/** "Siège Paris 2" → "siege-paris-2". */
export function slugify(name) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

/** Trimmed text of at most `max` characters, no control characters nor < > ("" if absent and optional). */
export function text(v, max, field, required = false) {
  const t = typeof v === "string" ? v.trim() : "";
  if ((required && !t) || t.length > max || /[\u0000-\u001f\u007f<>]/.test(t.replace(/\n/g, ""))) {
    throw new OrgError(400, "invalid_field", `${field}: ${required ? "required, " : ""}${max} characters at most, no control characters nor < >`);
  }
  return t;
}

function named(name) {
  const clean = text(name, 100, "name", true);
  const slug = slugify(clean);
  if (!slug) throw new OrgError(400, "invalid_field", "name: needs at least one letter or digit");
  return { name: clean, slug };
}

export const taken = (e) => e?.code === "SQLITE_CONSTRAINT_UNIQUE";

// --- organisations ----------------------------------------------------------------

const orgOut = (o) => ({ slug: o.slug, name: o.name, description: o.description, sites: o.sites ?? 0, createdAt: o.created_at, updatedAt: o.updated_at });

export function listOrgs(db) {
  return db
    .prepare("SELECT o.*, (SELECT COUNT(*) FROM site WHERE org_id = o.id) AS sites FROM organization o ORDER BY o.name COLLATE NOCASE")
    .all()
    .map(orgOut);
}

/** The row (with its id), or 404. */
export function orgRow(db, slug) {
  const o = db.prepare("SELECT * FROM organization WHERE slug = ?").get(slug);
  if (!o) throw new OrgError(404, "not_found", "no such organisation");
  return o;
}

export function getOrg(db, slug) {
  const o = orgRow(db, slug);
  return { ...orgOut(o), sites: listSites(db, o.id) };
}

/** @param {Record<string, unknown>} fields (from the request body, checked here) */
export function createOrg(db, fields) {
  const { name, description } = fields;
  const n = named(name);
  const now = Date.now();
  try {
    db.prepare("INSERT INTO organization (slug, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(n.slug, n.name, text(description, 1000, "description"), now, now);
  } catch (e) {
    if (taken(e)) throw new OrgError(409, "name_taken", "an organisation with this name exists");
    throw e;
  }
  const o = orgRow(db, n.slug);
  db.prepare("UPDATE organization SET wrapped_key = ? WHERE id = ?").run(newOrgKey(o.id), o.id);
  return orgOut(o);
}

/** The organisation's wrapped key, created on first use for organisations made before lot B. */
export function orgKeyOf(db, orgId) {
  const o = db.prepare("SELECT wrapped_key FROM organization WHERE id = ?").get(orgId);
  if (!o) throw new OrgError(404, "not_found", "no such organisation");
  if (o.wrapped_key) return o.wrapped_key;
  const wrapped = newOrgKey(orgId);
  db.prepare("UPDATE organization SET wrapped_key = ? WHERE id = ? AND wrapped_key IS NULL").run(wrapped, orgId);
  return db.prepare("SELECT wrapped_key FROM organization WHERE id = ?").get(orgId).wrapped_key;
}

/** Renaming keeps the slug: links stay valid. */
/** @param {Record<string, unknown>} fields (from the request body, checked here) */
export function updateOrg(db, slug, fields) {
  const { name, description } = fields;
  const o = orgRow(db, slug);
  db.prepare("UPDATE organization SET name = ?, description = ?, updated_at = ? WHERE id = ?").run(
    name === undefined ? o.name : named(name).name,
    description === undefined ? o.description : text(description, 1000, "description"),
    Date.now(),
    o.id
  );
  return orgOut(orgRow(db, slug));
}

export function deleteOrg(db, slug) {
  const o = orgRow(db, slug);
  if (db.prepare("SELECT 1 FROM site WHERE org_id = ?").get(o.id)) throw new OrgError(409, "org_not_empty", "delete its sites first");
  db.prepare("DELETE FROM organization WHERE id = ?").run(o.id);
}

// --- sites ------------------------------------------------------------------------

const siteOut = (s) => ({
  slug: s.slug,
  name: s.name,
  status: s.status,
  address: s.address,
  description: s.description,
  hasDiagram: Boolean(s.has_diagram),
  devices: s.devices ?? 0,
  racks: s.racks ?? 0,
  createdAt: s.created_at,
  updatedAt: s.updated_at,
});
const SITE_SELECT = "SELECT s.*, EXISTS (SELECT 1 FROM site_diagram WHERE site_id = s.id) AS has_diagram, (SELECT COUNT(*) FROM device WHERE site_id = s.id) AS devices, (SELECT COUNT(*) FROM rack WHERE site_id = s.id) AS racks FROM site s";

export function listSites(db, orgId) {
  return db.prepare(`${SITE_SELECT} WHERE s.org_id = ? ORDER BY s.name COLLATE NOCASE`).all(orgId).map(siteOut);
}

export function siteRow(db, orgId, slug) {
  const s = db.prepare(`${SITE_SELECT} WHERE s.org_id = ? AND s.slug = ?`).get(orgId, slug);
  if (!s) throw new OrgError(404, "not_found", "no such site");
  return s;
}

export const getSite = (db, orgId, slug) => siteOut(siteRow(db, orgId, slug));

function status(v, fallback) {
  if (v === undefined) return fallback;
  if (!SITE_STATUSES.includes(v)) throw new OrgError(400, "invalid_field", `status: one of ${SITE_STATUSES.join(", ")}`);
  return v;
}

/** @param {Record<string, unknown>} fields (from the request body, checked here) */
export function createSite(db, orgId, fields) {
  const { name, status: st, address, description } = fields;
  const n = named(name);
  const now = Date.now();
  try {
    db.prepare("INSERT INTO site (org_id, slug, name, status, address, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
      orgId,
      n.slug,
      n.name,
      status(st, "active"),
      text(address, 300, "address"),
      text(description, 1000, "description"),
      now,
      now
    );
  } catch (e) {
    if (taken(e)) throw new OrgError(409, "name_taken", "a site with this name exists in this organisation");
    throw e;
  }
  return getSite(db, orgId, n.slug);
}

/** @param {Record<string, unknown>} fields (from the request body, checked here) */
export function updateSite(db, orgId, slug, fields) {
  const { name, status: st, address, description } = fields;
  const s = siteRow(db, orgId, slug);
  db.prepare("UPDATE site SET name = ?, status = ?, address = ?, description = ?, updated_at = ? WHERE id = ?").run(
    name === undefined ? s.name : named(name).name,
    status(st, s.status),
    address === undefined ? s.address : text(address, 300, "address"),
    description === undefined ? s.description : text(description, 1000, "description"),
    Date.now(),
    s.id
  );
  return getSite(db, orgId, slug);
}

/** Its diagram goes with it (ON DELETE CASCADE); its devices must be deleted first. */
export function deleteSite(db, orgId, slug) {
  const s = siteRow(db, orgId, slug);
  if (db.prepare("SELECT 1 FROM device WHERE site_id = ?").get(s.id)) throw new OrgError(409, "site_not_empty", "delete its devices first");
  db.prepare("DELETE FROM site WHERE id = ?").run(s.id);
}

// --- diagram ----------------------------------------------------------------------

/** The scene as stored (a JSON string, sent as is) and its version; version 0 = none yet. */
export function getDiagram(db, siteId) {
  const d = db.prepare("SELECT scene, version, updated_at, updated_by FROM site_diagram WHERE site_id = ?").get(siteId);
  return d ? { scene: d.scene, version: d.version, updatedAt: d.updated_at, updatedBy: d.updated_by } : { scene: null, version: 0, updatedAt: null, updatedBy: null };
}

/** Saves over `baseVersion` only: someone else's save in between is a 409, never overwritten.
 *  The version replaced goes to the history first when it is due (see HISTORY_GAP), or always
 *  with `keep` (a restore). Copied in SQL: the old scene never comes into memory. */
export function saveDiagram(db, siteId, scene, baseVersion, actor, { keep = false, now = Date.now() } = {}) {
  if (typeof scene !== "string" || Buffer.byteLength(scene) > MAX_SCENE_BYTES) throw new OrgError(413, "diagram_too_large", "5 MiB at most");
  let parsed;
  try {
    parsed = JSON.parse(scene);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.elements)) throw new OrgError(400, "invalid_diagram", "an Excalidraw scene with an elements array");
  const elements = parsed.elements.length;
  parsed = null; // RAM: not held during the write
  return db
    .transaction(() => {
      const cur = db.prepare("SELECT version, updated_at, updated_by FROM site_diagram WHERE site_id = ?").get(siteId);
      const current = cur?.version ?? 0;
      if (baseVersion !== current) throw new OrgError(409, "version_conflict", "the diagram changed since it was loaded", { version: current });
      if (cur) {
        const last = db.prepare("SELECT MAX(updated_at) AS t FROM site_diagram_history WHERE site_id = ?").get(siteId).t;
        if (keep || cur.updated_by !== actor || last === null || cur.updated_at - last >= HISTORY_GAP) snapshot(db, siteId);
      }
      db.prepare(
        "INSERT INTO site_diagram (site_id, scene, version, updated_at, updated_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT (site_id) DO UPDATE SET scene = excluded.scene, version = excluded.version, updated_at = excluded.updated_at, updated_by = excluded.updated_by"
      ).run(siteId, scene, current + 1, now, actor);
      db.prepare("UPDATE site SET updated_at = ? WHERE id = ?").run(now, siteId);
      return { version: current + 1, updatedAt: now, elements };
    })
    .immediate();
}

/** The current version into the history, then the oldest beyond HISTORY_KEEP dropped. */
function snapshot(db, siteId) {
  db.prepare(
    "INSERT OR IGNORE INTO site_diagram_history (site_id, version, scene, elements, updated_at, updated_by) SELECT site_id, version, scene, json_array_length(scene, '$.elements'), updated_at, updated_by FROM site_diagram WHERE site_id = ?"
  ).run(siteId);
  db.prepare(
    "DELETE FROM site_diagram_history WHERE site_id = ? AND version <= (SELECT version FROM site_diagram_history WHERE site_id = ? ORDER BY version DESC LIMIT 1 OFFSET ?)"
  ).run(siteId, siteId, HISTORY_KEEP);
}

/** The past versions, newest first, without their scenes (bounded by HISTORY_KEEP). */
export function listDiagramHistory(db, siteId) {
  return db
    .prepare("SELECT version, elements, updated_at, updated_by FROM site_diagram_history WHERE site_id = ? ORDER BY version DESC")
    .all(siteId)
    .map((h) => ({ version: h.version, elements: h.elements, updatedAt: h.updated_at, updatedBy: h.updated_by }));
}

/** One past version, scene included. */
export function getDiagramVersion(db, siteId, version) {
  const h = db.prepare("SELECT scene, version, updated_at, updated_by FROM site_diagram_history WHERE site_id = ? AND version = ?").get(siteId, version);
  if (!h) throw new OrgError(404, "not_found", "no such diagram version");
  return { scene: h.scene, version: h.version, updatedAt: h.updated_at, updatedBy: h.updated_by };
}

/** A past version saved as a new one (over `baseVersion`); the one it replaces stays in the history. */
export function restoreDiagram(db, siteId, version, baseVersion, actor) {
  const { scene } = getDiagramVersion(db, siteId, version);
  return saveDiagram(db, siteId, scene, baseVersion, actor, { keep: true });
}

// --- demo data --------------------------------------------------------------------

/** Once per database (user_version 0 → 1): the "Hivora" organisation, documentation ranges only. */
export function seedDemo(db) {
  if (db.pragma("user_version", { simple: true }) >= 1) return false;
  const fresh = !db.prepare("SELECT 1 FROM organization").get();
  db.transaction(() => {
    if (fresh) {
      createOrg(db, { name: "Hivora", description: "Organisation de démonstration (adresses et domaine de documentation)." });
      const { id } = orgRow(db, "hivora");
      createSite(db, id, { name: "Siège", address: "1 rue de l'Exemple, 75000 Paris", description: "Bureaux : LAN 192.0.2.0/24, intranet.example.com." });
      createSite(db, id, { name: "Datacenter", address: "Zone d'activité Exemple", description: "Salle serveurs : 198.51.100.0/24, services *.example.com." });
    }
    db.pragma("user_version = 1");
  })();
  return fresh;
}
