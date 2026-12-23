// Shapes returned by /api/orgs (lib/server/orgs.mjs).
export type SiteStatus = "active" | "planned" | "retired";

export interface Org {
  slug: string;
  name: string;
  description: string;
  sites: number;
  createdAt: number;
  updatedAt: number;
}

export interface Site {
  slug: string;
  name: string;
  status: SiteStatus;
  address: string;
  description: string;
  hasDiagram: boolean;
  devices: number;
  racks: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrgDetail extends Omit<Org, "sites"> {
  sites: Site[];
}

export interface SiteDetail extends Site {
  org: { slug: string; name: string };
}

export interface SiteDiagram {
  scene: string | null; // Excalidraw scene, JSON
  version: number; // 0: none saved yet
  updatedAt: number | null;
  updatedBy: string | null;
}

/** A past version of a site's diagram, as listed (its scene: GET …/diagram/history/<version>). */
export interface DiagramVersion {
  version: number;
  elements: number;
  updatedAt: number;
  updatedBy: string | null;
}

export type DeviceRole = "router" | "switch" | "firewall" | "server" | "vm" | "access-point" | "load-balancer" | "storage" | "workstation" | "printer" | "other";

/** /api/orgs/…/devices (lib/server/devices.mjs): never the secrets, only whether there are some. */
export interface Device {
  id: number;
  name: string;
  role: DeviceRole;
  vendor: string;
  model: string;
  serial: string;
  osVersion: string;
  mgmtIp: string;
  status: SiteStatus;
  notes: string;
  hasSecrets: boolean;
  rackId: number | null;
  rackU: number | null; // lowest unit it fills
  uHeight: number;
  createdAt: number;
  updatedAt: number;
}

/** Sealed with the organisation's key; revealed on demand (POST …/secrets, traced). */
export interface DeviceSecrets {
  username?: string;
  password?: string;
  snmpCommunity?: string;
  enablePassword?: string;
  notes?: string;
}

/** /api/orgs/…/racks (lib/server/racks.mjs): a rack with the devices it holds. */
export interface Rack {
  id: number;
  name: string;
  height: number; // units, 1 to 60
  notes: string;
  devices: (Pick<Device, "id" | "name" | "role" | "vendor" | "model" | "status" | "uHeight"> & { rackU: number })[];
  createdAt: number;
  updatedAt: number;
}
