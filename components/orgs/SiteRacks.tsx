"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Search, Trash2, Waypoints } from "lucide-react";
import { useAsk } from "@/components/ask";
import { ExportMenu } from "@/components/ExportMenu";
import { download, fileName, svgToPng } from "@/lib/export/download";
import { racksSvg } from "@/lib/export/racks-svg";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { DEVICE_ROLES } from "@/components/orgs/SiteDevices";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { authMessage } from "@/hooks/useAuth";
import type { Device, Rack } from "@/types/org";

type Placed = Rack["devices"][number];
/** A unit clicked: a free one (place a device there) or a device already in the rack (move, resize, take out). */
type Slot = { rackU: number; device?: Placed };

const ROW = "1.75rem"; // height of one unit on screen

/** The "Baies" tab of a site: its racks, and the front view of the selected one. */
/** PNG and SVG of one rack, or of all the site's racks side by side. */
function rackExports(racks: Rack[], one: Rack, title: string): [string, () => Promise<void> | void][][] {
  const subtitle = `Vue de face · exporté le ${new Date().toLocaleDateString("fr-FR")}`;
  const of = (list: Rack[], label: string) => {
    const drawn = () => racksSvg(list, { title: label, subtitle, roles: DEVICE_ROLES });
    return [
      async () => {
        const { svg, width, height } = drawn();
        download(fileName(label, "png"), await svgToPng(svg, width, height));
      },
      () => download(fileName(label, "svg"), drawn().svg),
    ] as const;
  };
  const [onePng, oneSvg] = of([one], `${title} · ${one.name}`);
  const [allPng, allSvg] = of(racks, `${title} · baies`);
  return [
    [
      [`Baie ${one.name} · PNG`, onePng],
      [`Baie ${one.name} · SVG`, oneSvg],
    ],
    [
      [`Toutes les baies (${racks.length}) · PNG`, allPng],
      [`Toutes les baies (${racks.length}) · SVG`, allSvg],
    ],
  ];
}

export function SiteRacks({ path, title, canEdit, onChange }: { path: string; title: string; canEdit: boolean; onChange: () => void }) {
  const ask = useAsk();
  const [racks, setRacks] = useState<Rack[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Rack | "new" | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setRacks(await api<Rack[]>(`${path}/racks`));
    } catch (e) {
      setError(authMessage(e));
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);

  const rack = racks?.find((r) => r.id === selectedId) ?? racks?.[0];
  const changed = () => {
    load();
    onChange();
  };

  const remove = async (r: Rack) => {
    if (!(await ask({ title: `Supprimer la baie ${r.name} ?`, description: r.devices.length ? `Ses ${r.devices.length} équipements restent sur le site, hors baie.` : undefined, action: "Supprimer", danger: true }))) return;
    try {
      await api(`${path}/racks/${r.id}`, { method: "DELETE" });
      setSelectedId(null);
      changed();
    } catch (e) {
      setError(authMessage(e));
    }
  };

  if (racks && !racks.length) {
    return (
      <div className="grid flex-1 place-items-center rounded-xl border border-dashed text-center">
        <div className="max-w-md space-y-3 p-6">
          <Waypoints className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">Aucune baie sur ce site</p>
          <p className="text-sm text-muted-foreground">Créez une baie, puis placez-y les équipements du site, unité par unité.</p>
          {canEdit && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" /> Nouvelle baie
            </Button>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
        <RackDialog path={path} rack={editing} onClose={() => setEditing(null)} onSaved={(r) => (setSelectedId(r.id), changed())} />
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <nav className="flex flex-col gap-1" aria-label="Baies du site">
        {racks?.map((r) => {
          const used = r.devices.reduce((n, d) => n + d.uHeight, 0);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedId(r.id)}
              aria-current={r.id === rack?.id}
              className={cn("flex items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors", r.id === rack?.id ? "bg-foreground text-background" : "hover:bg-muted")}
            >
              <span className="truncate font-medium">{r.name}</span>
              <span className="shrink-0 text-xs tabular-nums opacity-70">
                {used}/{r.height} U
              </span>
            </button>
          );
        })}
        {canEdit && (
          <Button variant="outline" size="sm" className="mt-2" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Nouvelle baie
          </Button>
        )}
      </nav>

      {rack && (
        <section className="flex min-h-0 flex-col gap-3" aria-label={`Baie ${rack.name}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{rack.name}</h2>
            <span className="text-sm text-muted-foreground">
              {rack.height} U · {rack.devices.length} équipement{rack.devices.length > 1 ? "s" : ""}
            </span>
            <span className="ml-auto">
              <ExportMenu groups={rackExports(racks!, rack, title)} />
            </span>
            {canEdit && (
              <span className="flex gap-1">
                <Button variant="ghost" size="icon" onClick={() => setEditing(rack)} aria-label="Modifier la baie" title="Modifier">
                  <Pencil className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => remove(rack)} aria-label="Supprimer la baie" title="Supprimer" className="hover:text-danger">
                  <Trash2 className="size-4" />
                </Button>
              </span>
            )}
          </div>
          {rack.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">{rack.notes}</p>}
          {error && <p className="text-sm text-danger">{error}</p>}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <FrontView rack={rack} canEdit={canEdit} onSlot={setSlot} />
          </div>
        </section>
      )}

      <RackDialog path={path} rack={editing} onClose={() => setEditing(null)} onSaved={(r) => (setSelectedId(r.id), changed())} />
      {rack && <PlaceDialog path={path} rack={rack} slot={slot} onClose={() => setSlot(null)} onDone={() => (setSlot(null), changed())} />}
    </div>
  );
}

/** Front view, highest unit on top: devices as blocks over their units, free units clickable. */
function FrontView({ rack, canEdit, onSlot }: { rack: Rack; canEdit: boolean; onSlot: (s: Slot) => void }) {
  const h = rack.height;
  const taken = new Set(rack.devices.flatMap((d) => Array.from({ length: d.uHeight }, (_, i) => d.rackU + i)));
  const row = (u: number) => h - u + 1; // grid row of unit u
  return (
    <div className="mx-auto grid max-w-xl gap-x-2 rounded-lg border-x-8 border-y-4 border-foreground/80 bg-muted/40 p-1" style={{ gridTemplateColumns: "2rem minmax(0,1fr)", gridTemplateRows: `repeat(${h}, ${ROW})` }}>
      {Array.from({ length: h }, (_, i) => h - i).map((u) => (
        <span key={`n${u}`} className="flex items-center justify-end text-[10px] tabular-nums text-muted-foreground" style={{ gridColumn: 1, gridRow: row(u) }}>
          {u}
        </span>
      ))}
      {Array.from({ length: h }, (_, i) => h - i)
        .filter((u) => !taken.has(u))
        .map((u) =>
          canEdit ? (
            <button
              key={`f${u}`}
              type="button"
              onClick={() => onSlot({ rackU: u })}
              aria-label={`Placer un équipement en U${u}`}
              className="group border-b border-dashed border-foreground/10 text-left text-xs text-transparent hover:bg-primary/10 hover:text-muted-foreground focus-visible:text-muted-foreground"
              style={{ gridColumn: 2, gridRow: row(u) }}
            >
              <Plus className="ml-2 inline size-3" aria-hidden /> Placer ici
            </button>
          ) : (
            <span key={`f${u}`} className="border-b border-dashed border-foreground/10" style={{ gridColumn: 2, gridRow: row(u) }} />
          )
        )}
      {rack.devices.map((d) => (
        <button
          key={d.id}
          type="button"
          disabled={!canEdit}
          onClick={() => onSlot({ rackU: d.rackU, device: d })}
          title={`${d.name} · U${d.rackU}${d.uHeight > 1 ? `–${d.rackU + d.uHeight - 1}` : ""}`}
          className={cn(
            "my-px flex min-w-0 items-center gap-3 rounded-sm border bg-card px-3 text-left text-sm shadow-sm",
            canEdit && "hover:border-primary",
            d.status === "retired" && "opacity-50",
            d.status === "planned" && "border-dashed"
          )}
          style={{ gridColumn: 2, gridRow: `${row(d.rackU + d.uHeight - 1)} / span ${d.uHeight}` }}
        >
          <span className="truncate font-medium">{d.name}</span>
          <span className="truncate text-xs text-muted-foreground">{[DEVICE_ROLES[d.role], d.vendor, d.model].filter(Boolean).join(" · ")}</span>
          <span className="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">{d.uHeight} U</span>
        </button>
      ))}
    </div>
  );
}

/** Create or edit a rack: name, height in units, notes. */
function RackDialog({ path, rack, onClose, onSaved }: { path: string; rack: Rack | "new" | null; onClose: () => void; onSaved: (r: Rack) => void }) {
  const [f, setF] = useState({ name: "", height: 42, notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!rack) return;
    setF(rack === "new" ? { name: "", height: 42, notes: "" } : { name: rack.name, height: rack.height, notes: rack.notes });
    setError("");
  }, [rack]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = rack === "new" ? await api<Rack>(`${path}/racks`, { method: "POST", body: f }) : await api<Rack>(`${path}/racks/${rack!.id}`, { method: "PATCH", body: f });
      onClose();
      onSaved(saved);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!rack} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={rack === "new" ? "Nouvelle baie" : "Modifier la baie"} closeLabel="Fermer">
        <form onSubmit={submit} className="grid gap-3">
          <Label htmlFor="rack-name">Nom</Label>
          <Input id="rack-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} required autoFocus placeholder="Baie A1" />
          <Label htmlFor="rack-height">Hauteur (U)</Label>
          <Input id="rack-height" type="number" min={1} max={60} value={f.height} onChange={(e) => setF({ ...f, height: Number(e.target.value) })} required />
          <Label htmlFor="rack-notes">Notes</Label>
          <Textarea id="rack-notes" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={1000} placeholder="Salle, rangée, alimentation…" />
          {error && <p className="text-sm text-danger">{error}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || !f.name.trim()} aria-busy={busy}>
              {rack === "new" ? "Créer" : "Enregistrer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Place a device of the site at a unit (free slot), or move, resize or take out a placed one. */
function PlaceDialog({ path, rack, slot, onClose, onDone }: { path: string; rack: Rack; slot: Slot | null; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [candidates, setCandidates] = useState<Device[] | null>(null);
  const [deviceId, setDeviceId] = useState<number | null>(null);
  const [rackU, setRackU] = useState(1);
  const [uHeight, setUHeight] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const placed = slot?.device;

  useEffect(() => {
    if (!slot) return;
    setQ("");
    setDeviceId(slot.device?.id ?? null);
    setRackU(slot.rackU);
    setUHeight(slot.device?.uHeight ?? 1);
    setError("");
  }, [slot]);

  // Devices of the site not in a rack yet (first 200 matching the search).
  useEffect(() => {
    if (!slot || placed) return;
    const t = setTimeout(() => {
      api<{ items: Device[] }>(`${path}/devices`, { query: { q } })
        .then((p) => setCandidates(p.items.filter((d) => d.rackId === null)))
        .catch((e) => setError(authMessage(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [slot, placed, q, path]);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      await api(`${path}/devices/${deviceId}`, { method: "PATCH", body });
      onDone();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save({ rackId: rack.id, rackU, uHeight });
  };

  return (
    <Dialog open={!!slot} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={placed ? `${placed.name} dans ${rack.name}` : `Placer un équipement dans ${rack.name}`} closeLabel="Fermer">
        <form onSubmit={submit} className="grid gap-3">
          {!placed && (
            <>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, éditeur, modèle, IP…" className="pl-10" aria-label="Rechercher un équipement" autoFocus />
              </div>
              <div className="max-h-56 overflow-y-auto rounded-md border" role="radiogroup" aria-label="Équipements hors baie">
                {candidates?.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">Aucun équipement hors baie{q ? " pour cette recherche" : " sur ce site"}.</p>}
                {candidates?.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={deviceId === d.id}
                    onClick={() => (setDeviceId(d.id), setUHeight(d.uHeight))}
                    className={cn("flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm", deviceId === d.id ? "bg-foreground text-background" : "hover:bg-muted")}
                  >
                    <span className="truncate font-medium">{d.name}</span>
                    <span className="truncate text-xs opacity-70">{[DEVICE_ROLES[d.role], d.vendor, d.model].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1">
              <Label htmlFor="place-u">Unité la plus basse</Label>
              <Input id="place-u" type="number" min={1} max={rack.height} value={rackU} onChange={(e) => setRackU(Number(e.target.value))} required />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="place-h">Hauteur (U)</Label>
              <Input id="place-h" type="number" min={1} max={rack.height} value={uHeight} onChange={(e) => setUHeight(Number(e.target.value))} required />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Occupe U{rackU}
            {uHeight > 1 ? ` à U${rackU + uHeight - 1}` : ""}.
          </p>
          {error && <p className="text-sm text-danger">{error}</p>}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            {placed && (
              <Button type="button" variant="ghost" className="mr-auto hover:text-danger" disabled={busy} onClick={() => save({ rackId: null })}>
                Retirer de la baie
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || deviceId === null} aria-busy={busy}>
              {placed ? "Enregistrer" : "Placer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
