// The old browser inventory (Dexie "assets"), kept only to import it into a site (lot B3).
export type AssetType =
  | "router"
  | "switch"
  | "firewall"
  | "server"
  | "vm"
  | "ap"
  | "loadbalancer"
  | "storage"
  | "database"
  | "other";

export type AssetEnv = "prod" | "staging" | "dev" | "test" | "mgmt";

export interface Asset {
  id: string;
  name: string;
  type: AssetType;
  hostname?: string;
  ips: string[]; // CIDR notation
  vlans: number[];
  os?: string;
  role?: string;
  env: AssetEnv;
  site?: string;
  rack?: string;
  tags: string[];
  notes?: string;
  diagramIds: string[]; // linked diagram IDs
  createdAt: number;
  updatedAt: number;
}
