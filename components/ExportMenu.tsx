"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** "Exporter ▾" button: groups of [label, action] separated by a rule; an action failing shows its message. */
export function ExportMenu({ groups }: { groups: [string, () => Promise<void> | void][][] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void> | void) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export impossible");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="flex items-center gap-2">
      {error && (
        <span className="text-xs text-danger" role="alert">
          {error}
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Download />} Exporter
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-64">
          {groups.map((items, i) => (
            <div key={i}>
              {i > 0 && <DropdownMenuSeparator />}
              {items.map(([label, action]) => (
                <DropdownMenuItem key={label} onSelect={() => run(action)}>
                  {label}
                </DropdownMenuItem>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
