"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side?: "right" | "left";
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
};

export function Sheet({
  open,
  onOpenChange,
  side = "right",
  children,
  className,
  ariaLabel,
}: SheetProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const panel = (
    <div className="fixed inset-0 z-50">
      <button
        aria-label="Close drawer backdrop"
        className="absolute inset-0 bg-black/50"
        onClick={() => onOpenChange(false)}
      />
      <div
        aria-label={ariaLabel}
        className={cn(
          "absolute top-0 h-full w-[min(100vw,42rem)] border-l border-border bg-panel text-foreground shadow-none transition-transform",
          side === "right" ? "right-0 translate-x-0" : "left-0 translate-x-0 border-l-0 border-r",
          className,
        )}
        style={{
          transitionDuration: "240ms",
          transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
        }}
      >
        {children}
      </div>
    </div>
  );

  return createPortal(panel, document.body);
}
