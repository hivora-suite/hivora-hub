import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A rule; with children, a centred label on the line ("ou"). */
export function Separator({ className, orientation = "horizontal", children }: { className?: string; orientation?: "horizontal" | "vertical"; children?: ReactNode }) {
  if (children) {
    return (
      <div role="separator" className={cn("flex items-center gap-3 text-xs text-muted-foreground", className)}>
        <span className="h-px flex-1 bg-border" />
        {children}
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }
  return <div role="separator" aria-orientation={orientation} className={cn("shrink-0 bg-border", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)} />;
}
