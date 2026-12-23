"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

/** Live date and time for the top bar (rendered after mount: no server/client mismatch). */
export function Clock({ className }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return null;
  return (
    <time dateTime={now.toISOString()} className={className}>
      <span className="capitalize">{format(now, "EEE d MMM", { locale: fr })}</span>
      <span className="ml-2 font-mono tabular-nums text-foreground">{format(now, "HH:mm:ss")}</span>
    </time>
  );
}
