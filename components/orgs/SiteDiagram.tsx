"use client";

import "@excalidraw/excalidraw/index.css";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { History, Loader2, Pencil, RotateCcw, Save, X } from "lucide-react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { View } from "hivora-sketch";
import { useAsk } from "@/components/ask";
import { ExportMenu } from "@/components/ExportMenu";
import { download, fileName, svgToPng } from "@/lib/export/download";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api/client";
import { authMessage, useAuth } from "@/hooks/useAuth";
import type { SiteDiagram as Diagram, DiagramVersion } from "@/types/org";

// Hivora Sketch (Excalidraw + network equipment, vendor/) touches `window` at import time: client-only.
// The editor's fonts, served by the hub (Dockerfile) rather than by an outside site.
if (typeof window !== "undefined") (window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = "/";
const HivoraSketch = dynamic(() => import("hivora-sketch").then((m) => m.HivoraSketch), { ssr: false });
const SketchPreview = dynamic(() => import("hivora-sketch").then((m) => m.SketchPreview), { ssr: false });

const PADDING = 16; // as SketchPreview

/** The scene as a picture on a white background: its presentation zone, or all of it (`whole`). */
async function sceneSvg(scene: string, whole: boolean) {
  const data = JSON.parse(scene);
  const elements = (data.elements ?? []).filter((e: { isDeleted?: boolean }) => !e.isDeleted);
  if (!elements.length) throw new Error("Schéma vide : rien à exporter.");
  const [{ exportToSvg, getCommonBounds }, { viewBoxFor, viewOf }] = await Promise.all([import("@excalidraw/excalidraw"), import("hivora-sketch")]);
  const svg = await exportToSvg({
    elements,
    appState: { ...data.appState, exportBackground: true, viewBackgroundColor: "#ffffff", exportWithDarkMode: false },
    files: data.files ?? {},
    exportPadding: PADDING,
  });
  const view = whole ? null : viewOf(data);
  if (view) {
    const [minX, minY] = getCommonBounds(elements);
    svg.setAttribute("viewBox", viewBoxFor(view, minX, minY, PADDING));
    svg.setAttribute("width", String(view.width + PADDING * 2));
    svg.setAttribute("height", String(view.height + PADDING * 2));
  }
  return { svg: new XMLSerializer().serializeToString(svg), width: parseFloat(svg.getAttribute("width") ?? "0"), height: parseFloat(svg.getAttribute("height") ?? "0") };
}

const isDark = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");

/** A site's diagram: a read-only picture (its presentation zone, or all of it); "Éditer" opens
 *  the editor full screen. Stored on the server, versioned: a concurrent save is refused;
 *  "Historique" shows the past versions and restores one. */
export function SiteDiagram({ path, title, canEdit }: { path: string; title: string; canEdit: boolean }) {
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setDiagram(await api<Diagram>(`${path}/diagram`));
    } catch (e) {
      setError(authMessage(e));
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);

  if (!diagram) {
    return <div className="grid flex-1 place-items-center text-sm text-muted-foreground">{error || <Loader2 className="size-5 animate-spin" aria-label="Chargement" />}</div>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">{status(diagram)}</span>
        {error && (
          <span className="text-danger" role="alert">
            {error}
          </span>
        )}
        {diagram.scene && (
          <span className="ml-auto">
            <ExportMenu groups={exportGroups(diagram.scene, title)} />
          </span>
        )}
        {diagram.version > 0 && (
          <Button variant="outline" size="sm" onClick={() => setHistory(true)}>
            <History /> Historique
          </Button>
        )}
        {canEdit && (
          <Button size="sm" className={diagram.scene ? "" : "ml-auto"} onClick={() => setEditing(true)}>
            <Pencil /> Éditer
          </Button>
        )}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border bg-card p-4">
        {diagram.scene ? (
          <SketchPreview scene={diagram.scene} theme={isDark() ? "dark" : "light"} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            {canEdit ? "Pas encore de schéma : cliquez sur Éditer pour le dessiner." : "Pas encore de schéma."}
          </div>
        )}
      </div>
      {history && (
        <DiagramHistory
          path={path}
          current={diagram}
          canEdit={canEdit}
          onClose={() => setHistory(false)}
          onRestored={() => {
            setHistory(false);
            load();
          }}
        />
      )}
      {editing && (
        <DiagramEditor
          path={path}
          title={title}
          diagram={diagram}
          onSaved={setDiagram}
          onClose={() => setEditing(false)}
          onReload={() => {
            setEditing(false);
            load();
          }}
        />
      )}
    </div>
  );
}

/** PNG and SVG (of the presentation zone and of the whole scene when there is a zone), and the source. */
function exportGroups(scene: string, title: string): [string, () => Promise<void> | void][][] {
  const name = `${title} schema`;
  const png = (whole: boolean) => async () => {
    const { svg, width, height } = await sceneSvg(scene, whole);
    download(fileName(name, "png"), await svgToPng(svg, width, height));
  };
  const svg = (whole: boolean) => async () => download(fileName(name, "svg"), (await sceneSvg(scene, whole)).svg);
  const zone = !!JSON.parse(scene)?.hivora?.view; // stored by hivora-sketch withView
  return [
    zone
      ? [
          ["Zone de présentation · PNG", png(false)],
          ["Zone de présentation · SVG", svg(false)],
          ["Schéma entier · PNG", png(true)],
          ["Schéma entier · SVG", svg(true)],
        ]
      : [
          ["Image PNG", png(true)],
          ["Image vectorielle SVG", svg(true)],
        ],
    [["Source Excalidraw (.excalidraw)", () => download(fileName(name, "excalidraw"), scene, "application/json")]],
  ];
}

const status = (d: Diagram) =>
  d.version ? `Version ${d.version} · ${format(d.updatedAt!, "dd/MM/yyyy HH:mm", { locale: fr })}${d.updatedBy ? ` · ${d.updatedBy}` : ""}` : "Pas encore de schéma";

// Autosave: AUTOSAVE_IDLE after the last change, and at most once per AUTOSAVE_GAP: each save
// uploads the whole scene and writes an audit entry. The server groups them in its history.
const AUTOSAVE_IDLE = 3000;
const AUTOSAVE_GAP = 15000;

/** Full-screen editor over the page. Saves by itself (and on Ctrl+S, on leaving the tab, on closing). */
function DiagramEditor({
  path,
  title,
  diagram,
  onSaved,
  onClose,
  onReload,
}: {
  path: string;
  title: string;
  diagram: Diagram;
  onSaved: (d: Diagram) => void;
  onClose: () => void;
  onReload: () => void;
}) {
  const ask = useAsk();
  const me = useAuth((s) => s.user?.username ?? null);
  const [initial] = useState(() => (diagram.scene ? JSON.parse(diagram.scene) : null));
  const [version, setVersion] = useState(diagram.version);
  const [view, setView] = useState<View | null>(initial?.hivora?.view ?? null);
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI | null>(null);
  const [dirty, setDirtyState] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const savedHash = useRef<number | null>(null);
  const hashOf = useRef<((elements: readonly unknown[]) => number) | null>(null);
  // Refs: read by saves chained after one in flight, and by the timer.
  const dirtyRef = useRef(false);
  const versionRef = useRef(diagram.version);
  const conflictRef = useRef(false);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastSave = useRef(0);
  const saveRef = useRef<() => Promise<boolean>>(async () => true);

  const setDirty = (v: boolean) => {
    dirtyRef.current = v;
    setDirtyState(v);
  };

  useEffect(() => {
    import("@excalidraw/excalidraw").then((m) => (hashOf.current = m.hashElementsVersion as never));
    document.body.style.overflow = "hidden"; // the page under the editor stays still
    return () => {
      document.body.style.overflow = "";
      clearTimeout(timer.current);
    };
  }, []);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    if (conflictRef.current) return;
    timer.current = setTimeout(() => saveRef.current(), Math.max(AUTOSAVE_IDLE, lastSave.current + AUTOSAVE_GAP - Date.now()));
  }, []);

  const write = useCallback(async () => {
    if (!excalidraw || !dirtyRef.current || conflictRef.current) return !conflictRef.current;
    setSaving(true);
    setError("");
    try {
      const { serializeAsJSON } = await import("@excalidraw/excalidraw");
      const { withView } = await import("hivora-sketch");
      // Hashed with deleted elements, as onChange sees them: else a deletion stays "unsaved" forever.
      const hash = hashOf.current?.(excalidraw.getSceneElementsIncludingDeleted()) ?? null;
      const scene = withView(serializeAsJSON(excalidraw.getSceneElements(), excalidraw.getAppState(), excalidraw.getFiles(), "local"), view);
      const saved = await api<{ version: number; updatedAt: number }>(`${path}/diagram`, { method: "PUT", body: { scene, version: versionRef.current } });
      versionRef.current = saved.version;
      lastSave.current = Date.now();
      setVersion(saved.version);
      setSavedAt(saved.updatedAt);
      onSaved({ scene, version: saved.version, updatedAt: saved.updatedAt, updatedBy: me });
      savedHash.current = hash;
      // Edits made while the request was in flight are still unsaved: the next autosave takes them.
      const still = hash === null || hashOf.current!(excalidraw.getSceneElementsIncludingDeleted()) !== hash;
      setDirty(still);
      if (still) schedule();
      return true;
    } catch (e) {
      const c = e instanceof ApiError && e.code === "version_conflict";
      conflictRef.current = c;
      setConflict(c);
      setError(authMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  }, [excalidraw, view, path, onSaved, me, schedule]);

  // One save at a time, in order: a save asked during another runs after it, on the new version.
  const save = useCallback(() => {
    clearTimeout(timer.current);
    return (chain.current = chain.current.then(write));
  }, [write]);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const close = async () => {
    if (dirtyRef.current && !(await save()) && !(await ask({ title: "Fermer sans enregistrer ?", description: "Les dernières modifications du schéma n'ont pas pu être enregistrées et seront perdues.", action: "Fermer", danger: true })))
      return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    };
    const onHide = () => document.visibilityState === "hidden" && dirtyRef.current && save();
    const onLeave = (e: BeforeUnloadEvent) => dirtyRef.current && e.preventDefault();
    addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
    addEventListener("beforeunload", onLeave);
    return () => {
      removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      removeEventListener("beforeunload", onLeave);
    };
  }, [save]);

  const state = saving
    ? "Enregistrement…"
    : conflict
      ? "Enregistrement automatique arrêté"
      : dirty
        ? "Modifications en attente"
        : savedAt
          ? `Enregistré à ${format(savedAt, "HH:mm:ss")}`
          : "Enregistrement automatique";

  // In <body>: an animated (transformed) ancestor would otherwise contain the fixed layer.
  return createPortal(
    <div className="animate-overlay fixed inset-0 z-50 flex flex-col gap-3 bg-background p-3" role="dialog" aria-modal aria-label={`Schéma de ${title}`}>
      <div className="flex flex-wrap items-center gap-3 px-1 text-sm">
        <h2 className="text-lg font-semibold">
          Schéma <span className="font-light text-muted-foreground">· {title}</span>
        </h2>
        <span className="text-muted-foreground">{version ? `Version ${version}` : "Nouveau"}</span>
        <span className="text-muted-foreground" aria-live="polite">
          {state}
        </span>
        {error && (
          <span className="text-danger" role="alert">
            {error}
          </span>
        )}
        <div className="ml-auto flex gap-2">
          {conflict && (
            <Button variant="outline" size="sm" onClick={onReload}>
              <RotateCcw /> Recharger
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={save} disabled={!dirty || saving || conflict} aria-busy={saving} title="Enregistrer maintenant (Ctrl+S)">
            <Save /> Enregistrer
          </Button>
          <Button variant="ghost" size="icon" onClick={close} aria-label="Fermer l'éditeur" title="Fermer">
            <X />
          </Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border">
        <HivoraSketch
          excalidrawAPI={setExcalidraw}
          initialData={initial && { elements: initial.elements, appState: { viewBackgroundColor: initial.appState?.viewBackgroundColor }, files: initial.files, scrollToContent: true }}
          theme={isDark() ? "dark" : "light"}
          langCode="fr-FR"
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
          view={view}
          onViewChange={(v) => {
            setView(v);
            setDirty(true);
            schedule();
          }}
          onChange={(elements) => {
            if (!hashOf.current) return;
            const hash = hashOf.current(elements);
            if (savedHash.current === null) savedHash.current = hash; // first render: the loaded scene
            if (hash === savedHash.current) return;
            if (!dirtyRef.current) setDirty(true);
            schedule(); // re-armed on each change: saved once the drawing pauses
          }}
        />
      </div>
    </div>,
    document.body
  );
}

/** The past versions (newest first): one previewed at a time, restorable as a new version (undoable). */
function DiagramHistory({ path, current, canEdit, onClose, onRestored }: { path: string; current: Diagram; canEdit: boolean; onClose: () => void; onRestored: () => void }) {
  const [items, setItems] = useState<DiagramVersion[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [scene, setScene] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef<number | null>(null); // a slow answer for an earlier pick is dropped

  useEffect(() => {
    api<{ items: DiagramVersion[] }>(`${path}/diagram/history`).then(
      (r) => setItems(r.items),
      (e) => setError(authMessage(e))
    );
  }, [path]);

  const pick = async (v: number) => {
    latest.current = v;
    setPicked(v);
    setScene(null); // one scene in memory at a time
    setError("");
    try {
      const d = await api<Diagram>(`${path}/diagram/history/${v}`);
      if (latest.current === v) setScene(d.scene);
    } catch (e) {
      setError(authMessage(e));
    }
  };

  const restore = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`${path}/diagram/history/${picked}`, { method: "POST", body: { version: current.version } });
      onRestored();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const when = (t: number) => format(t, "dd/MM/yyyy HH:mm", { locale: fr });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Historique du schéma"
        description="Une version est gardée toutes les 5 minutes d'édition et à chaque changement d'auteur (50 au plus). Restaurer crée une nouvelle version : la version actuelle reste dans l'historique."
        closeLabel="Fermer"
        className="max-w-5xl"
      >
        <div className="grid min-h-0 gap-4 sm:grid-cols-[14rem_1fr]">
          <ul className="grid max-h-[60vh] content-start gap-1 overflow-y-auto text-sm">
            <li className="rounded-md bg-muted px-3 py-2">
              <div className="font-medium">Version {current.version} · actuelle</div>
              <div className="text-xs text-muted-foreground">
                {current.updatedAt && when(current.updatedAt)}
                {current.updatedBy && ` · ${current.updatedBy}`}
              </div>
            </li>
            {items?.map((h) => (
              <li key={h.version}>
                <button
                  className={`w-full rounded-md px-3 py-2 text-left transition-colors hover:bg-muted ${picked === h.version ? "ring-2 ring-primary" : ""}`}
                  onClick={() => pick(h.version)}
                  aria-pressed={picked === h.version}
                >
                  <div className="font-medium">Version {h.version}</div>
                  <div className="text-xs text-muted-foreground">
                    {when(h.updatedAt)}
                    {h.updatedBy && ` · ${h.updatedBy}`} · {h.elements} élément{h.elements > 1 ? "s" : ""}
                  </div>
                </button>
              </li>
            ))}
            {items && !items.length && <li className="px-3 py-2 text-muted-foreground">Pas encore de version passée.</li>}
            {!items && !error && <Loader2 className="m-3 size-4 animate-spin" aria-label="Chargement" />}
          </ul>
          <div className="relative grid h-[60vh] place-items-center overflow-hidden rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {picked === null ? "Choisissez une version pour la voir." : scene ? <SketchPreview scene={scene} theme={isDark() ? "dark" : "light"} /> : <Loader2 className="size-5 animate-spin" aria-label="Chargement" />}
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 text-sm">
          {error && (
            <span className="mr-auto text-danger" role="alert">
              {error}
            </span>
          )}
          {canEdit && (
            <Button size="sm" onClick={restore} disabled={picked === null || !scene || busy} aria-busy={busy}>
              <RotateCcw /> Restaurer la version {picked ?? ""}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
