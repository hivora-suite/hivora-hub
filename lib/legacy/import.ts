// Lot B3: the old browser inventory (Dexie "assets", "diagrams") turned into server requests.
// Pure (type imports only): scripts/check-legacy.mjs runs it.
import type { Asset, AssetType } from "@/types/asset";
import type { Diagram } from "@/types/diagram";

const ROLES: Record<AssetType, string> = {
  router: "router",
  switch: "switch",
  firewall: "firewall",
  server: "server",
  vm: "vm",
  ap: "access-point",
  loadbalancer: "load-balancer",
  storage: "storage",
  database: "server",
  other: "other",
};

const bare = (cidr: string) => cidr.trim().replace(/\/\d+$/, "");
/** IPv4 with each part ≤ 255, or anything with ":" (IPv6, checked by the server). */
export const looksIp = (s: string) => /^(\d{1,3})(\.\d{1,3}){3}$/.test(s) ? s.split(".").every((n) => Number(n) <= 255) : s.includes(":");

/** POST …/devices body: first IP as management address, everything without a field in the notes. */
export function assetToDevice(a: Asset) {
  const ips = a.ips.map(bare).filter(Boolean);
  const mgmtIp = ips.find(looksIp) ?? "";
  const extra = [
    a.hostname && `Nom d'hôte : ${a.hostname}`,
    ips.length > (mgmtIp ? 1 : 0) && `Adresses : ${a.ips.join(", ")}`,
    a.vlans.length > 0 && `VLAN : ${a.vlans.join(", ")}`,
    a.type === "database" && "Type : base de données",
    a.role && `Rôle : ${a.role}`,
    `Environnement : ${a.env}`,
    a.site && `Site (ancien inventaire) : ${a.site}`,
    a.rack && `Baie : ${a.rack}`,
    a.tags.length > 0 && `Étiquettes : ${a.tags.join(", ")}`,
    a.notes,
  ].filter(Boolean);
  return { name: a.name.trim().slice(0, 100), role: ROLES[a.type] ?? "other", osVersion: (a.os ?? "").slice(0, 100), mgmtIp, notes: extra.join("\n").slice(0, 2000) };
}

/** PUT …/diagram scene: the Excalidraw file format, files given the id and date Excalidraw expects. */
export function diagramToScene(d: Diagram) {
  const files = Object.fromEntries(Object.entries(d.files ?? {}).map(([id, f]) => [id, { id, mimeType: f.mimeType, dataURL: f.dataURL, created: d.updatedAt }]));
  return JSON.stringify({ type: "excalidraw", version: 2, source: "hivora-hub", elements: d.elements ?? [], appState: { viewBackgroundColor: d.appState?.viewBackgroundColor ?? "#ffffff" }, files });
}
