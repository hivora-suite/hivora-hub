import { cn } from "@/lib/utils";

/** "Hivora / Hub" wordmark with a short honey rule between the two words:
 *  stacked and centred (login), or `inline` for the top bar. */
export function Brand({ className, large = false, inline = false }: { className?: string; large?: boolean; inline?: boolean }) {
  if (inline) {
    return (
      <span className={cn("inline-flex items-center gap-2", className)}>
        <span className="text-lg font-semibold leading-none tracking-tight">Hivora</span>
        <span aria-hidden className="h-4 w-0.5 rounded-full bg-primary" />
        <span className="text-sm leading-none text-muted-foreground">Hub</span>
      </span>
    );
  }
  return (
    <span className={cn("grid justify-items-center text-center", large ? "gap-2" : "gap-1", className)}>
      <span className={cn("font-semibold leading-none tracking-tight", large ? "text-5xl" : "text-xl")}>Hivora</span>
      <span aria-hidden className={cn("h-0.5 rounded-full bg-primary", large ? "w-10" : "w-6")} />
      <span className={cn("leading-none text-muted-foreground", large ? "text-lg" : "text-xs")}>Hub</span>
    </span>
  );
}
