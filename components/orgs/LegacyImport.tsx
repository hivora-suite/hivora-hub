"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { useAsk } from "@/components/ask";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { db } from "@/lib/db";
import { assetToDevice, diagramToScene } from "@/lib/legacy/import";
import { authMessage } from "@/hooks/useAuth";
import type { Asset } from "@/types/asset";
import type { Diagram } from "@/types/diagram";
import type { SiteDiagram } from "@/types/org";

/** Lot B3: the old inventory and diagrams of this browser, imported into this site. Each one imported
 *  leaves the browser; shown only while some are left. */
export function LegacyImport({ path, onImported }: { path: string; onImported: (what: "devices" | "diagram") => void }) {
  const ask = useAsk();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [diagrams, setDiagrams] = useState<Diagram[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [a, d] = await Promise.all([db.assets.toArray(), db.diagrams.toArray()]).catch(() => [[], []] as [Asset[], Diagram[]]);
    setAssets(a);
    setDiagrams(d);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!assets.length && !diagrams.length) return null;

  const importAssets = async () => {
    setBusy(true);
    const failed: string[] = [];
    for (const a of assets) {
      try {
        await api(`${path}/devices`, { method: "POST", body: assetToDevice(a) });
        await db.assets.delete(a.id);
      } catch (e) {
        failed.push(`${a.name} : ${authMessage(e)}`);
      }
    }
    setErrors(failed);
    await load();
    setBusy(false);
    onImported("devices");
  };

  const importDiagram = async (d: Diagram) => {
    setBusy(true);
    setErrors([]);
    try {
      const current = await api<SiteDiagram>(`${path}/diagram`);
      const replaces = !!current.scene && (JSON.parse(current.scene).elements?.length ?? 0) > 0;
      const ok =
        !replaces ||
        (await ask({ title: `Remplacer le schéma du site par « ${d.name} » ?`, description: "Le schéma actuel du site est remplacé et ne pourra pas être récupéré.", action: "Remplacer", danger: true })) !== null;
      if (ok) {
        await api(`${path}/diagram`, { method: "PUT", body: { scene: diagramToScene(d), version: current.version } });
        await db.diagrams.delete(d.id);
        await db.diagramVersions.where("diagramId").equals(d.id).delete();
        await load();
        onImported("diagram");
      }
    } catch (e) {
      setErrors([`${d.name} : ${authMessage(e)}`]);
    }
    setBusy(false);
  };

  return (
    <section className="rounded-md border border-primary/40 bg-primary/5 px-4 py-3 text-sm" aria-label="Ancien inventaire">
      <p className="font-medium">Ancien inventaire de ce navigateur</p>
      <p className="mt-0.5 text-muted-foreground">
        Les anciennes pages Inventaire et Schémas sont supprimées : importez ce qu&apos;il en reste dans ce site. Chaque élément importé est retiré du navigateur.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Import en cours" />}
        {assets.length > 0 && (
          <Button size="sm" disabled={busy} onClick={importAssets}>
            <Upload /> Importer {assets.length} équipement{assets.length > 1 ? "s" : ""}
          </Button>
        )}
        {diagrams.map((d) => (
          <Button key={d.id} size="sm" variant="outline" disabled={busy} onClick={() => importDiagram(d)} title="Devient le schéma de ce site">
            <Upload /> Schéma « {d.name} »
          </Button>
        ))}
      </div>
      {errors.length > 0 && (
        <ul className="mt-2 list-inside list-disc text-xs text-danger" role="alert">
          {errors.slice(0, 10).map((e) => (
            <li key={e}>{e}</li>
          ))}
          {errors.length > 10 && <li>et {errors.length - 10} autres</li>}
        </ul>
      )}
    </section>
  );
}
