import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

const variants = {
  default: "border-transparent bg-primary text-primary-foreground",
  secondary: "border-transparent bg-muted text-foreground",
  outline: "",
  destructive: "border-transparent bg-danger text-white",
};

export function Badge({ className, variant = "outline", ...props }: ComponentProps<"span"> & { variant?: keyof typeof variants }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium", variants[variant], className)}
      {...props}
    />
  );
}
