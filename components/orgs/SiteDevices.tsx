"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Boxes, BrickWallFire, ChevronDown, CircleHelp, Eye, EyeOff, HardDrive, KeyRound, Monitor, Network, Pencil, Plus, Printer, Router, Search, Server, Split, Trash2, Wifi, type LucideIcon } from "lucide-react";
import { useAsk } from "@/components/ask";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Table, TBody, TEmpty, THead, Td, Th, Tr } from "@/components/ui/table";
import { SITE_STATUS, StatusBadge } from "@/components/orgs/shared";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { concerns, cveRows, vendorCounts } from "@/lib/vulns/rows";
import { looksIp } from "@/lib/legacy/import";
import { authMessage } from "@/hooks/useAuth";
import { useVulns } from "@/hooks/useVulns";
import type { Device, DeviceRole, DeviceSecrets, SiteStatus } from "@/types/org";

export const DEVICE_ROLES: Record<DeviceRole, string> = {
  router: "Routeur",
  switch: "Commutateur",
  firewall: "Pare-feu",
  server: "Serveur",
  vm: "Machine virtuelle",
  "access-point": "Borne Wi-Fi",
  "load-balancer": "Répartiteur de charge",
  storage: "Stockage",
  workstation: "Poste de travail",
  printer: "Imprimante",
  other: "Autre",
};
const SECRET_LABELS: [keyof DeviceSecrets, string, boolean][] = [
  ["username", "Identifiant", false],
  ["password", "Mot de passe", true],
  ["enablePassword", "Mot de passe enable / root", true],
  ["snmpCommunity", "Communauté SNMP", true],
  ["notes", "Notes sensibles", false],
];

type Page = { items: Device[]; total: number };
type Form = Omit<Device, "id" | "hasSecrets" | "rackId" | "rackU" | "uHeight" | "createdAt" | "updatedAt">; // the place in a rack is set from the Baies tab
const EMPTY: Form = { name: "", role: "switch", vendor: "", model: "", serial: "", osVersion: "", mgmtIp: "", status: "active", notes: "" };

/** CVEs per device (vendor, then product and version: lib/vulns/versions.ts), from the "Failles" cache of this browser. */
function useVendorCves() {
  const { advisories, kev, epss, nvd, load } = useVulns();
  useEffect(() => {
    if (!advisories.length) load();
  }, [advisories.length, load]);
  const rows = useMemo(() => cveRows(advisories, kev, epss, Date.now(), [], nvd), [advisories, kev, epss, nvd]);
  const vendors = useMemo(() => vendorCounts(rows).map(([v]) => v), [rows]);
  // One count per vendor + model + version: a site's 40 identical switches cost one pass over the CVEs.
  const cache = useMemo(() => new Map<string, { hit: number; check: number; exploited: number }>(), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const of = useCallback(
    (d: Device) => {
      if (!d.vendor) return null;
      const key = [d.vendor, d.model, d.osVersion].join("\u0000").toLowerCase();
      if (cache.has(key)) return cache.get(key)!;
      const seen = rows.map((r) => [r, concerns(r, d)] as const).filter(([, c]) => c === "hit" || c === "check");
      const hit = seen.filter(([, c]) => c === "hit").length;
      const counts = { hit, check: seen.length - hit, exploited: seen.filter(([r]) => r.kev).length };
      cache.set(key, counts);
      return counts;
    },
    [rows, cache]
  );
  return { of, vendors };
}

/** The "Équipements" tab of a site: list (200 per page, server search), create/edit, sealed access. */
export function SiteDevices({ path, canEdit, onChange }: { path: string; canEdit: boolean; onChange: () => void }) {
  const router = useRouter();
  const ask = useAsk();
  const setFilter = useVulns((s) => s.setFilter);
  const { of, vendors } = useVendorCves();
  const [q, setQ] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Device | "new" | null>(null);
  const [revealed, setRevealed] = useState<{ device: Device; secrets: DeviceSecrets } | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulk, setBulk] = useState(false);
  const toggle = (id: number) => setSelected((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const allShown = !!page?.items.length && page.items.every((d) => selected.has(d.id));

  const load = useCallback(
    async (offset = 0) => {
      try {
        const next = await api<Page>(`${path}/devices`, { query: { q, offset: String(offset) } });
        setPage((prev) => (offset && prev ? { ...next, items: [...prev.items, ...next.items] } : next));
        setError("");
      } catch (e) {
        setError(authMessage(e));
      }
    },
    [path, q]
  );
  useEffect(() => {
    const t = setTimeout(() => load(), q ? 250 : 0); // search as you type, debounced
    setSelected(new Set());
    return () => clearTimeout(t);
  }, [load, q]);

  const changed = () => {
    load();
    onChange();
  };

  const remove = async (d: Device) => {
    if (!(await ask({ title: `Supprimer ${d.name} ?`, description: d.hasSecrets ? "Ses accès chiffrés sont supprimés avec lui." : undefined, action: "Supprimer", danger: true }))) return;
    try {
      await api(`${path}/devices/${d.id}`, { method: "DELETE" });
      changed();
    } catch (e) {
      setError(authMessage(e));
    }
  };

  const reveal = async (d: Device) => {
    try {
      setRevealed({ device: d, secrets: await api<DeviceSecrets>(`${path}/devices/${d.id}/secrets`, { method: "POST" }) });
    } catch (e) {
      setError(authMessage(e));
    }
  };

  const showCves = (d: Device) => {
    setFilter({ essential: false, device: { name: d.name, vendor: d.vendor, model: d.model, osVersion: d.osVersion }, vendors: [], watched: false, fleet: false, q: "", days: null });
    router.push("/veille#failles");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Nom, éditeur, modèle, IP, n° de série" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" aria-label="Rechercher un équipement" />
        </div>
        <span className="text-xs text-muted-foreground">{page ? `${page.total} équipement${page.total > 1 ? "s" : ""}` : ""}</span>
        {canEdit && selected.size > 0 && (
          <span className="flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1 text-sm">
            <strong className="font-medium tabular-nums">{selected.size}</strong> sélectionné{selected.size > 1 ? "s" : ""}
            <Button size="sm" onClick={() => setBulk(true)}>
              <Pencil className="size-4" /> Modifier la sélection
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Désélectionner
            </Button>
          </span>
        )}
        {canEdit && (
          <Button className="ml-auto" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Nouvel équipement
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <Table frameClassName="min-h-0 flex-1">
        <THead className="sticky top-0 z-10 bg-muted">
          <Tr>
            {canEdit && (
              <Th className="w-8">
                <input
                  type="checkbox"
                  aria-label="Sélectionner tous les équipements affichés"
                  checked={allShown}
                  onChange={() => setSelected(allShown ? new Set() : new Set(page?.items.map((d) => d.id)))}
                  className="size-4 accent-[var(--primary)]"
                />
              </Th>
            )}
            <Th>Nom</Th>
            <Th>Éditeur et modèle</Th>
            <Th>IP de gestion</Th>
            <Th>Statut</Th>
            <Th title="Failles connues de l'éditeur (veille CERT-FR, CISA KEV)">Failles</Th>
            <Th>Accès</Th>
            {canEdit && <Th className="w-20" />}
          </Tr>
        </THead>
        <TBody>
          {page?.items.length === 0 && <TEmpty colSpan={canEdit ? 8 : 6}>{q ? "Aucun équipement ne correspond." : "Aucun équipement sur ce site."}</TEmpty>}
          {page?.items.map((d) => {
            const cves = of(d);
            return (
              <Tr key={d.id} className={cn("group", selected.has(d.id) && "bg-primary/5")}>
                {canEdit && (
                  <Td>
                    <input type="checkbox" aria-label={`Sélectionner ${d.name}`} checked={selected.has(d.id)} onChange={() => toggle(d.id)} className="size-4 accent-[var(--primary)]" />
                  </Td>
                )}
                <Td>
                  <div className="font-medium">{d.name}</div>
                  <div className="text-xs text-muted-foreground">{DEVICE_ROLES[d.role]}</div>
                </Td>
                <Td>
                  <div>{d.vendor || "—"}</div>
                  <div className="text-xs text-muted-foreground">{[d.model, d.osVersion].filter(Boolean).join(" · ")}</div>
                </Td>
                <Td className="font-mono text-xs">{d.mgmtIp || "—"}</Td>
                <Td>
                  <StatusBadge status={d.status} />
                </Td>
                <Td className="whitespace-nowrap text-xs">
                  {cves && cves.hit + cves.check > 0 ? (
                    <button
                      type="button"
                      onClick={() => showCves(d)}
                      className="grid text-left hover:underline"
                      title={`Concernées : la version est dans une plage d'un avis. À vérifier : version, produit ou plage incertains${d.osVersion ? "" : " (renseignez la version du logiciel)"}. Voir ces failles dans la veille.`}
                    >
                      {cves.hit > 0 && (
                        <span className="font-medium">
                          {cves.hit} concernée{cves.hit > 1 ? "s" : ""}
                          {cves.exploited > 0 && <span className="ml-1 font-semibold text-danger">· {cves.exploited} exploitée{cves.exploited > 1 ? "s" : ""}</span>}
                        </span>
                      )}
                      {cves.check > 0 && (
                        <span className="text-muted-foreground">
                          {cves.check} à vérifier{!cves.hit && cves.exploited > 0 && <span className="ml-1 font-semibold text-danger">· {cves.exploited} exploitée{cves.exploited > 1 ? "s" : ""}</span>}
                        </span>
                      )}
                    </button>
                  ) : (
                    <span className="text-muted-foreground">{d.vendor ? "Aucune connue" : "—"}</span>
                  )}
                </Td>
                <Td>
                  {d.hasSecrets ? (
                    canEdit ? (
                      <Button variant="ghost" size="sm" onClick={() => reveal(d)} title="Afficher les accès (tracé dans le journal)">
                        <Eye className="size-4" /> Révéler
                      </Button>
                    ) : (
                      <KeyRound className="size-4 text-muted-foreground" aria-label="Accès enregistrés" />
                    )
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </Td>
                {canEdit && (
                  <Td className="whitespace-nowrap text-right">
                    <span className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      <Button variant="ghost" size="icon" onClick={() => setEditing(d)} aria-label={`Modifier ${d.name}`}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => remove(d)} aria-label={`Supprimer ${d.name}`}>
                        <Trash2 className="size-4" />
                      </Button>
                    </span>
                  </Td>
                )}
              </Tr>
            );
          })}
        </TBody>
      </Table>
      {page && page.items.length < page.total && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => load(page.items.length)}>
            Afficher {Math.min(200, page.total - page.items.length)} de plus
          </Button>
        </div>
      )}

      <BulkDialog
        open={bulk}
        devices={page?.items.filter((d) => selected.has(d.id)) ?? []}
        path={path}
        vendors={vendors}
        onClose={() => setBulk(false)}
        onDone={(failed) => {
          setSelected(new Set(failed));
          changed();
        }}
      />

      <DeviceDialog
        device={editing}
        vendors={vendors}
        onClose={() => setEditing(null)}
        onSubmit={async (f, secrets) => {
          const body = { ...f, ...(secrets !== undefined && { secrets }) };
          if (editing === "new") await api(`${path}/devices`, { method: "POST", body });
          else if (editing) await api(`${path}/devices/${editing.id}`, { method: "PATCH", body });
          setEditing(null);
          changed();
        }}
      />

      <Dialog open={!!revealed} onOpenChange={(o) => !o && setRevealed(null)}>
        <DialogContent title={`Accès de ${revealed?.device.name ?? ""}`} closeLabel="Fermer">
          <p className="text-xs text-muted-foreground">Cette consultation est inscrite au journal. Fermez la fenêtre dès que possible.</p>
          <dl className="grid gap-2">
            {SECRET_LABELS.filter(([k]) => revealed?.secrets[k]).map(([k, label]) => (
              <div key={k}>
                <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                <dd className="select-all whitespace-pre-wrap break-all rounded-md bg-muted px-2 py-1 font-mono text-sm">{revealed?.secrets[k]}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type BulkField = "vendor" | "model" | "osVersion" | "status" | "role";
const BULK_LABELS: [BulkField, string][] = [
  ["osVersion", "Version du logiciel"],
  ["vendor", "Éditeur"],
  ["model", "Modèle"],
  ["status", "Statut"],
  ["role", "Rôle"],
];

/** The same values on several devices at once (only the ticked fields), one PATCH each: each change traced. */
function BulkDialog({ open, devices, path, vendors, onClose, onDone }: { open: boolean; devices: Device[]; path: string; vendors: string[]; onClose: () => void; onDone: (failed: number[]) => void }) {
  const [on, setOn] = useState<Partial<Record<BulkField, boolean>>>({});
  const [f, setF] = useState<Pick<Form, BulkField>>({ vendor: "", model: "", osVersion: "", status: "active", role: "switch" });
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    const same = <K extends BulkField>(k: K) => (devices.every((d) => d[k] === devices[0]?.[k]) ? devices[0]?.[k] : undefined);
    setF({ vendor: same("vendor") ?? "", model: same("model") ?? "", osVersion: same("osVersion") ?? "", status: same("status") ?? "active", role: same("role") ?? "switch" });
    setOn({ osVersion: true });
    setDone(0);
    setErrors([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const body = Object.fromEntries(BULK_LABELS.filter(([k]) => on[k]).map(([k]) => [k, f[k]]));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const failed: number[] = [];
    const messages: string[] = [];
    for (const [i, d] of devices.entries()) {
      try {
        await api(`${path}/devices/${d.id}`, { method: "PATCH", body });
      } catch (err) {
        failed.push(d.id);
        messages.push(`${d.name} : ${authMessage(err)}`);
      }
      setDone(i + 1);
    }
    setBusy(false);
    setErrors(messages);
    onDone(failed);
    if (!failed.length) onClose();
  };

  const input = (k: "vendor" | "model" | "osVersion", props: React.ComponentProps<typeof Input> = {}) => (
    <Input id={`bulk-${k}`} value={f[k]} disabled={!on[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} maxLength={100} {...props} />
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={`Modifier ${devices.length} équipement${devices.length > 1 ? "s" : ""}`} description="Cochez les champs à changer ; les autres restent tels quels sur chaque équipement." closeLabel="Fermer" className="max-w-xl">
        <form onSubmit={submit} className="grid gap-4">
          {BULK_LABELS.map(([k, label]) => (
            <div key={k} className={cn("grid items-center gap-3 rounded-lg border px-3 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]", on[k] ? "border-primary/60 bg-primary/5" : "opacity-80")}>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={!!on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} className="size-4 accent-[var(--primary)]" />
                {label}
              </label>
              {k === "status" ? (
                <div className="flex gap-1" role="radiogroup" aria-label="Statut">
                  {(Object.entries(SITE_STATUS) as [SiteStatus, [string, string]][]).map(([v, [l]]) => (
                    <button key={v} type="button" role="radio" aria-checked={f.status === v} disabled={!on.status} onClick={() => setF({ ...f, status: v })} className={cn("h-9 rounded-md border px-3 text-sm", f.status === v && on.status ? STATUS_ON[v] : "text-muted-foreground")}>
                      {l}
                    </button>
                  ))}
                </div>
              ) : k === "role" ? (
                <select id="bulk-role" value={f.role} disabled={!on.role} onChange={(e) => setF({ ...f, role: e.target.value as DeviceRole })} className="h-9 rounded-md border bg-card px-2 text-sm">
                  {Object.entries(DEVICE_ROLES).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              ) : k === "vendor" ? (
                input("vendor", { list: "bulk-vendors", placeholder: "Cisco, Fortinet…" })
              ) : k === "model" ? (
                input("model")
              ) : (
                input("osVersion", { placeholder: "7.4.5", autoFocus: true })
              )}
            </div>
          ))}
          <datalist id="bulk-vendors">
            {vendors.slice(0, 300).map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          {errors.length > 0 && (
            <ul className="list-inside list-disc text-xs text-danger" role="alert">
              {errors.slice(0, 8).map((m) => (
                <li key={m}>{m}</li>
              ))}
              {errors.length > 8 && <li>et {errors.length - 8} autres (restés sélectionnés)</li>}
            </ul>
          )}
          <div className="flex items-center justify-end gap-2">
            {busy && (
              <span className="mr-auto text-sm tabular-nums text-muted-foreground">
                {done}/{devices.length}…
              </span>
            )}
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || !Object.keys(body).length} aria-busy={busy}>
              Appliquer à {devices.length} équipement{devices.length > 1 ? "s" : ""}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const ROLE_ICONS: Record<DeviceRole, LucideIcon> = {
  router: Router,
  switch: Network,
  firewall: BrickWallFire,
  server: Server,
  vm: Boxes,
  "access-point": Wifi,
  "load-balancer": Split,
  storage: HardDrive,
  workstation: Monitor,
  printer: Printer,
  other: CircleHelp,
};
const STATUS_ON: Record<SiteStatus, string> = { active: "border-ok bg-ok/10 text-ok", planned: "border-warn bg-warn/10 text-warn", retired: "border-foreground/40 bg-muted text-foreground" };

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">{title}</h3>
    {children}
  </section>
);

/** Create/edit form, in sections: role tiles, identity, hardware, network, notes, then the sealed
 *  access (folded until opened). Secrets are write-only here: blank keeps them, filled replaces them all. */
function DeviceDialog({
  device,
  vendors,
  onClose,
  onSubmit,
}: {
  device: Device | "new" | null;
  vendors: string[];
  onClose: () => void;
  onSubmit: (f: Form, secrets?: DeviceSecrets | null) => Promise<void>;
}) {
  const isNew = device === "new";
  const [f, setF] = useState<Form>(EMPTY);
  const [secrets, setSecrets] = useState<DeviceSecrets>({});
  const [clear, setClear] = useState(false);
  const [access, setAccess] = useState(false); // access section open
  const [shown, setShown] = useState<Partial<Record<keyof DeviceSecrets, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!device) return;
    setF(device === "new" ? EMPTY : { name: device.name, role: device.role, vendor: device.vendor, model: device.model, serial: device.serial, osVersion: device.osVersion, mgmtIp: device.mgmtIp, status: device.status, notes: device.notes });
    setSecrets({});
    setClear(false);
    setAccess(device !== "new" && device.hasSecrets);
    setShown({});
    setError("");
  }, [device]);

  const filled = Object.values(secrets).some(Boolean);
  const badIp = !!f.mgmtIp.trim() && !looksIp(f.mgmtIp.trim());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(f, filled ? secrets : clear ? null : undefined);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof Form, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`dev-${k}`}>{label}</Label>
      <Input id={`dev-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} maxLength={100} {...props} />
    </div>
  );

  return (
    <Dialog open={!!device} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={isNew ? "Nouvel équipement" : `Modifier ${device?.name ?? "l'équipement"}`} closeLabel="Fermer" className="max-w-3xl gap-6 pb-0">
        <form onSubmit={submit} className="grid gap-7">
          <Section title="Rôle">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" role="radiogroup" aria-label="Rôle">
              {(Object.keys(DEVICE_ROLES) as DeviceRole[]).map((r) => {
                const Icon = ROLE_ICONS[r];
                const on = f.role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setF({ ...f, role: r })}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-center text-xs leading-tight transition-colors",
                      on ? "border-primary bg-primary/10 font-medium text-foreground ring-1 ring-primary" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("size-5", on && "text-primary")} aria-hidden />
                    {DEVICE_ROLES[r]}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="Identité">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              {field("name", "Nom (hostname)", { required: true, autoFocus: true, placeholder: "sw-core-01", className: "h-11 text-base" })}
              <div className="grid gap-1.5">
                <span className="text-sm font-medium" id="dev-status-label">
                  Statut
                </span>
                <div className="flex gap-1" role="radiogroup" aria-labelledby="dev-status-label">
                  {(Object.entries(SITE_STATUS) as [SiteStatus, [string, string]][]).map(([v, [label]]) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={f.status === v}
                      onClick={() => setF({ ...f, status: v })}
                      className={cn("h-11 rounded-md border px-4 text-sm transition-colors", f.status === v ? STATUS_ON[v] : "text-muted-foreground hover:bg-muted")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Section>

          <Section title="Matériel">
            <div className="grid gap-4 sm:grid-cols-2">
              {field("vendor", "Éditeur", { list: "dev-vendors", placeholder: "Cisco, Fortinet…" })}
              {field("model", "Modèle", { placeholder: "C9300-48P" })}
              {field("osVersion", "Version du logiciel", { placeholder: "17.9.4" })}
              {field("serial", "N° de série")}
            </div>
            <datalist id="dev-vendors">
              {vendors.slice(0, 300).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Section>

          <Section title="Réseau">
            <div className="grid gap-1.5 sm:max-w-sm">
              {field("mgmtIp", "IP de gestion", { placeholder: "192.0.2.10", maxLength: 64, className: "font-mono", "aria-invalid": badIp })}
              {badIp && <p className="text-xs text-danger">Adresse IPv4 ou IPv6 attendue (sans masque).</p>}
            </div>
          </Section>

          <Section title="Notes">
            <Textarea id="dev-notes" aria-label="Notes" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={2000} placeholder="Emplacement, contrat de support, contact…" />
          </Section>

          <section className="rounded-lg border">
            <button type="button" onClick={() => setAccess(!access)} aria-expanded={access} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium">
              <KeyRound className="size-4 text-primary" aria-hidden /> Accès chiffrés
              <span className="font-normal text-muted-foreground">{!isNew && device?.hasSecrets ? "· enregistrés" : "· facultatif"}</span>
              <ChevronDown className={cn("ml-auto size-4 transition-transform", access && "rotate-180")} aria-hidden />
            </button>
            {access && (
              <div className="grid gap-4 border-t px-4 py-4">
                <p className="text-xs text-muted-foreground">
                  Chiffrés avec la clé de l&apos;organisation, jamais affichés dans les listes.{" "}
                  {!isNew && device?.hasSecrets && "Laissez vide pour conserver les accès actuels ; remplir un champ remplace tous les accès."}
                </p>
                <div className={cn("grid gap-4 sm:grid-cols-2", clear && "opacity-50")}>
                  {SECRET_LABELS.map(([k, label, hidden]) => (
                    <div key={k} className={cn("grid gap-1.5", k === "notes" && "sm:col-span-2")}>
                      <Label htmlFor={`sec-${k}`}>{label}</Label>
                      {k === "notes" ? (
                        <Textarea id={`sec-${k}`} rows={2} value={secrets[k] ?? ""} disabled={clear} onChange={(e) => setSecrets({ ...secrets, [k]: e.target.value })} maxLength={500} autoComplete="off" />
                      ) : (
                        <div className="relative">
                          <Input
                            id={`sec-${k}`}
                            type={hidden && !shown[k] ? "password" : "text"}
                            value={secrets[k] ?? ""}
                            disabled={clear}
                            onChange={(e) => setSecrets({ ...secrets, [k]: e.target.value })}
                            maxLength={500}
                            autoComplete={hidden ? "new-password" : "off"}
                            className={cn(hidden && "pr-10")}
                          />
                          {hidden && (
                            <button
                              type="button"
                              onClick={() => setShown({ ...shown, [k]: !shown[k] })}
                              aria-label={shown[k] ? `Masquer ${label}` : `Afficher ${label}`}
                              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                            >
                              {shown[k] ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {!isNew && device?.hasSecrets && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={clear} disabled={filled} onChange={(e) => setClear(e.target.checked)} /> Effacer les accès enregistrés
                  </label>
                )}
              </div>
            )}
          </section>

          <div className="sticky bottom-0 -mx-7 flex items-center justify-end gap-2 border-t bg-card px-7 py-4">
            {error && <p className="mr-auto text-sm text-danger">{error}</p>}
            <Button type="button" variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || !f.name.trim() || badIp} aria-busy={busy}>
              {isNew ? "Créer l'équipement" : "Enregistrer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
