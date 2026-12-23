// Racks of a site (PLAN.md lot B2): plain functions over a database handle, shared by the API
// routes and scripts/check-orgs.mjs. A device sits in a rack of its own site, from U `rack_u`
// up over `u_height` units; two devices never share a unit.
import { OrgError, taken, text } from "./orgs.mjs";

export const MAX_U = 60;
const MAX_RACKS = 100; // per site: the list is read whole

export function int(v, min, max, field) {
  if (!Number.isInteger(v) || v < min || v > max) throw new OrgError(400, "invalid_field", `${field}: an integer from ${min} to ${max}`);
  return v;
}

const rackOut = (r, devices) => ({ id: r.id, name: r.name, height: r.height, notes: r.notes, devices, createdAt: r.created_at, updatedAt: r.updated_at });
const placedOut = (d) => ({ id: d.id, name: d.name, role: d.role, vendor: d.vendor, model: d.model, status: d.status, rackU: d.rack_u, uHeight: d.u_height });

/** The site's racks (name order), each with the devices it holds (lowest U first). */
export function listRacks(db, siteId) {
  const racks = db.prepare(`SELECT * FROM rack WHERE site_id = ? ORDER BY name LIMIT ${MAX_RACKS}`).all(siteId);
  const placed = db.prepare("SELECT id, name, role, vendor, model, status, rack_id, rack_u, u_height FROM device WHERE site_id = ? AND rack_id IS NOT NULL ORDER BY rack_u").all(siteId);
  return racks.map((r) => rackOut(r, placed.filter((d) => d.rack_id === r.id).map(placedOut)));
}

function rackRow(db, siteId, id) {
  const r = db.prepare("SELECT * FROM rack WHERE site_id = ? AND id = ?").get(siteId, Number(id));
  if (!r) throw new OrgError(404, "not_found", "no such rack");
  return r;
}

const top = (db, rackId) => db.prepare("SELECT MAX(rack_u + u_height - 1) AS u FROM device WHERE rack_id = ?").get(rackId).u ?? 0;

/** @param {Record<string, unknown>} b (request body, checked here) */
export function createRack(db, siteId, b) {
  if (db.prepare("SELECT COUNT(*) AS n FROM rack WHERE site_id = ?").get(siteId).n >= MAX_RACKS) throw new OrgError(409, "too_many_racks", `${MAX_RACKS} racks per site at most`);
  const now = Date.now();
  try {
    const id = db
      .prepare("INSERT INTO rack (site_id, name, height, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(siteId, text(b.name, 100, "name", true), b.height === undefined ? 42 : int(b.height, 1, MAX_U, "height"), text(b.notes, 1000, "notes"), now, now).lastInsertRowid;
    return rackOut(rackRow(db, siteId, id), []);
  } catch (e) {
    if (taken(e)) throw new OrgError(409, "name_taken", "a rack with this name exists on this site");
    throw e;
  }
}

/** A lower height is refused while a device sits above it. */
export function updateRack(db, siteId, id, b) {
  const r = rackRow(db, siteId, id);
  const height = b.height === undefined ? r.height : int(b.height, 1, MAX_U, "height");
  if (height < top(db, r.id)) throw new OrgError(409, "rack_too_small", "a device sits above this height");
  try {
    db.prepare("UPDATE rack SET name = ?, height = ?, notes = ?, updated_at = ? WHERE id = ?").run(
      b.name === undefined ? r.name : text(b.name, 100, "name", true),
      height,
      b.notes === undefined ? r.notes : text(b.notes, 1000, "notes"),
      Date.now(),
      r.id
    );
  } catch (e) {
    if (taken(e)) throw new OrgError(409, "name_taken", "a rack with this name exists on this site");
    throw e;
  }
  return listRacks(db, siteId).find((x) => x.id === r.id);
}

/** Its devices stay on the site, out of any rack. */
export function deleteRack(db, siteId, id) {
  const r = rackRow(db, siteId, id);
  db.transaction(() => {
    db.prepare("UPDATE device SET rack_id = NULL, rack_u = NULL WHERE rack_id = ?").run(r.id);
    db.prepare("DELETE FROM rack WHERE id = ?").run(r.id);
  })();
}

/** Checks a device's place (`f.rack_id`, `f.rack_u`, `f.u_height`): a rack of the site, inside it, on free units. */
export function checkPlacement(db, siteId, deviceId, f) {
  if (f.rack_id === null) return;
  const r = rackRow(db, siteId, f.rack_id);
  if (f.rack_u === null || f.rack_u + f.u_height - 1 > r.height) throw new OrgError(400, "invalid_field", `rackU: from 1 to ${r.height - f.u_height + 1} in this rack`);
  const clash = db
    .prepare("SELECT name FROM device WHERE rack_id = ? AND id IS NOT ? AND rack_u <= ? AND rack_u + u_height - 1 >= ?")
    .get(r.id, deviceId, f.rack_u + f.u_height - 1, f.rack_u);
  if (clash) throw new OrgError(409, "rack_overlap", "these units are taken", { device: clash.name });
}
