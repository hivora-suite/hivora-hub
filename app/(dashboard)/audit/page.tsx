"use client";

import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TBody, TEmpty, THead, Td, Th, Tr } from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { authMessage } from "@/hooks/useAuth";

interface Entry {
  id: number;
  at: number;
  actor: string | null;
  ip: string | null;
  userAgent: string | null;
  action: string;
  target: string | null;
  outcome: "ok" | "denied" | "failed";
  details: Record<string, unknown>;
}

const ACTIONS: Record<string, string> = {
  "auth.login": "Connexion",
  "auth.logout": "Déconnexion",
  "auth.password_change": "Changement de mot de passe",
  "auth.profile_update": "Profil modifié",
  "session.expired": "Session expirée",
  "session.revoke": "Session fermée",
  "access.denied": "Accès refusé",
  "totp.enroll": "TOTP : inscription",
  "totp.enable": "TOTP : activation",
  "totp.disable": "TOTP : désactivation",
  "user.create": "Compte créé",
  "user.update": "Compte modifié",
  "user.delete": "Compte supprimé",
  "user.password_reset": "Mot de passe réinitialisé",
  "user.totp_reset": "TOTP réinitialisé",
  "user.sessions_revoke": "Sessions fermées",
  "rss.fetch": "Lecture d'un flux RSS",
  "vulns.fetch": "Source de failles (CERT-FR, KEV, EPSS)",
  "org.create": "Organisation créée",
  "org.update": "Organisation modifiée",
  "org.delete": "Organisation supprimée",
  "site.create": "Site créé",
  "site.update": "Site modifié",
  "site.delete": "Site supprimé",
  "site.diagram_save": "Schéma enregistré",
  "device.create": "Équipement créé",
  "device.update": "Équipement modifié",
  "device.delete": "Équipement supprimé",
  "device.reveal": "Accès d'équipement révélé",
  "audit.verify": "Vérification du journal",
  "audit.purge": "Purge du journal",
  "service.unlocked": "Base ouverte",
  "service.unlock": "Déverrouillage",
};
const FILTERS = [
  { value: "", label: "Toutes les actions" },
  { value: "auth.", label: "Connexions" },
  { value: "access.", label: "Refus d'accès" },
  { value: "session.", label: "Sessions" },
  { value: "totp.", label: "Double authentification" },
  { value: "user.", label: "Comptes" },
  { value: "cli.", label: "Commandes en console" },
  { value: "service.", label: "Service" },
  { value: "rss.", label: "Flux RSS" },
  { value: "org.", label: "Organisations" },
  { value: "site.", label: "Sites et schémas" },
  { value: "device.", label: "Équipements" },
];
const OUTCOME = {
  ok: ["Réussi", "border-ok/40 text-ok"],
  denied: ["Refusé", "border-warn/40 text-warn"],
  failed: ["Échec", "border-danger/40 text-danger"],
} as const;
const SELECT = "h-9 rounded-md border border-input bg-card px-2 text-sm";

const actionLabel = (a: string) =>
  ACTIONS[a] ??
  (a.startsWith("cli.") ? `Console : ${a.slice(4).replace(/_/g, " ")}` : a);

/** Audit trail (admins): every connection, refusal and change, chained by HMAC. */
export default function AuditPage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  // "before" cursor of each page past the first: one page on screen at a time, never the whole journal.
  const [cursors, setCursors] = useState<number[]>([]);
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [actor, setActor] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [check, setCheck] = useState<{
    ok: boolean;
    count: number;
    brokenAt: number | null;
  } | null>(null);

  const load = useCallback(
    async (before?: number) => {
      setLoading(true);
      setError("");
      const q = new URLSearchParams();
      if (action) q.set("action", action);
      if (outcome) q.set("outcome", outcome);
      if (actor.trim()) q.set("actor", actor.trim().toLowerCase());
      if (before) q.set("before", String(before));
      try {
        const page = await api<{ entries: Entry[]; next: number | null }>(
          `/audit?${q}`,
        );
        setEntries(page.entries);
        setNext(page.next);
      } catch (e) {
        setError(authMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [action, outcome, actor],
  );

  useEffect(() => {
    setCursors([]);
    const t = setTimeout(() => load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const goTo = (c: number[]) => {
    setCursors(c);
    load(c.at(-1));
  };

  const verify = async () => {
    setCheck(null);
    try {
      setCheck(await api("/audit/verify"));
    } catch (e) {
      setError(authMessage(e));
    }
  };

  return (
    <div className="animate-enter page-fill">
      <PageHeader
        title="Journal"
        actions={
          <Button variant="outline" onClick={verify}>
            <ShieldCheck className="size-4" /> Vérifier l&apos;intégrité
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        {check && (
          <p
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${check.ok ? "border-ok/40 bg-ok/10" : "border-danger/40 bg-danger/10"}`}
            role="status"
          >
            {check.ok ? (
              <ShieldCheck className="size-4 text-ok" />
            ) : (
              <ShieldAlert className="size-4 text-danger" />
            )}
            {check.ok
              ? `Journal intact : ${check.count} entrées vérifiées, aucune modification ni suppression détectée.`
              : `Journal altéré à partir de l'entrée n° ${check.brokenAt} (${check.count} entrées valides avant).`}
          </p>
        )}
        {error && (
          <p
            className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm"
            role="alert"
          >
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <select
            className={SELECT}
            value={action}
            onChange={(e) => setAction(e.target.value)}
            aria-label="Type d'action"
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <select
            className={SELECT}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            aria-label="Résultat"
          >
            <option value="">Tous les résultats</option>
            <option value="ok">Réussis</option>
            <option value="denied">Refusés</option>
            <option value="failed">Échecs</option>
          </select>
          <Input
            className="w-48"
            placeholder="Utilisateur"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            aria-label="Utilisateur"
          />
        </div>

        <Table key={cursors.length} frameClassName="min-h-0 flex-1">
          <THead className="sticky top-0 z-10 bg-muted">
            <Tr>
              <Th>Date</Th>
              <Th>Utilisateur</Th>
              <Th>Action</Th>
              <Th>Cible</Th>
              <Th>Résultat</Th>
              <Th>Adresse IP</Th>
            </Tr>
          </THead>
          <TBody>
            {entries.length === 0 && !loading && (
              <TEmpty colSpan={6}>Aucune entrée.</TEmpty>
            )}
            {entries.map((e) => (
              <Tr
                key={e.id}
                title={[
                  e.userAgent,
                  Object.keys(e.details).length
                    ? JSON.stringify(e.details)
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n")}
              >
                <Td mono className="whitespace-nowrap text-xs">
                  {format(e.at, "dd/MM/yyyy HH:mm:ss", { locale: fr })}
                </Td>
                <Td>
                  {e.actor ?? (
                    <span className="text-muted-foreground">anonyme</span>
                  )}
                </Td>
                <Td>
                  {actionLabel(e.action)}
                  {typeof e.details.reason === "string" && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      ({e.details.reason.replace(/_/g, " ")})
                    </span>
                  )}
                </Td>
                <Td mono className="max-w-xs truncate text-xs">
                  {e.target}
                </Td>
                <Td>
                  <Badge className={OUTCOME[e.outcome][1]}>
                    {OUTCOME[e.outcome][0]}
                  </Badge>
                </Td>
                <Td mono className="text-xs">
                  {e.ip ?? "—"}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        {(next || cursors.length > 0) && (
          <div className="flex items-center justify-center gap-3">
            <Button
              variant="outline"
              onClick={() => goTo(cursors.slice(0, -1))}
              disabled={loading || !cursors.length}
            >
              <ChevronLeft className="size-4" /> Plus récentes
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                `Page ${cursors.length + 1}`
              )}
            </span>
            <Button
              variant="outline"
              onClick={() => next && goTo([...cursors, next])}
              disabled={loading || !next}
            >
              Plus anciennes <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
