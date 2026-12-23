"use client";

import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  className,
  children,
  closeLabel,
  ...props
}: Omit<ComponentProps<typeof D.Content>, "title"> & { title: ReactNode; description?: ReactNode; closeLabel: string }) {
  return (
    <D.Portal>
      <D.Overlay className="animate-overlay fixed inset-0 z-50 bg-black/40" />
      <D.Content
        className={cn(
          "animate-dialog fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl border bg-card p-7 shadow-lg",
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="grid min-w-0 flex-1 gap-1">
            <D.Title className="text-balance text-lg font-semibold leading-snug">{title}</D.Title>
            {description && <D.Description className="text-pretty text-sm leading-relaxed text-muted-foreground">{description}</D.Description>}
          </div>
          <D.Close className="group mt-1 rounded-md p-0.5 opacity-70 transition-[opacity,background-color] duration-200 hover:bg-muted hover:opacity-100 focus-visible:opacity-100" aria-label={closeLabel}>
            <X className="size-4 transition-transform duration-200 ease-out motion-safe:group-hover:rotate-90" />
          </D.Close>
        </div>
        {children}
      </D.Content>
    </D.Portal>
  );
}
