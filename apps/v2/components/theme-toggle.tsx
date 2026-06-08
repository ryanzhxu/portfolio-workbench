"use client";

import { MoonStar, Monitor, SunMedium } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

const modes = ["system", "light", "dark"] as const;

export function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const current = theme === "system" ? "system" : resolvedTheme === "dark" ? "dark" : "light";
  const index = modes.indexOf(current);
  const next = modes[(index + 1) % modes.length];

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => setTheme(next)}
      className="justify-start"
      aria-label="Toggle theme"
      title={`Theme: ${current}`}
    >
      {current === "light" && <SunMedium className="h-3.5 w-3.5" />}
      {current === "dark" && <MoonStar className="h-3.5 w-3.5" />}
      {current === "system" && <Monitor className="h-3.5 w-3.5" />}
      <span className="text-xs uppercase tracking-[0.16em]">{current}</span>
    </Button>
  );
}
