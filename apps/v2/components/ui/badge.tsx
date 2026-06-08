import * as React from "react";
import { cn } from "@/lib/cn";

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  tone?: "default" | "positive" | "negative" | "muted";
};

export function Badge({ className, tone = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-medium tracking-wide",
        tone === "default" && "border-border bg-panel text-foreground",
        tone === "positive" &&
          "border-[color:rgb(16_185_129_/_0.25)] bg-[rgb(6_78_59_/_0.36)] text-[color:var(--color-positive)]",
        tone === "negative" &&
          "border-[color:rgb(244_63_94_/_0.25)] bg-[rgb(136_19_55_/_0.36)] text-[color:var(--color-negative)]",
        tone === "muted" && "border-border bg-transparent text-[color:var(--muted)]",
        className,
      )}
      {...props}
    />
  );
}
