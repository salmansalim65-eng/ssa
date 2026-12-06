"use client";

import { useTheme } from "next-themes";
import { CheckIcon, MoonIcon, MonitorIcon, PaletteIcon, SunIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * The workspace's appearance.
 *
 * It used to be a straight light/dark switch, which left anyone who finds a
 * screen of white cards tiring with nowhere to go but full dark. Warm and Dim
 * sit between the two: still light enough to read a ledger in daylight, but
 * off pure white, which is where the glare comes from.
 *
 * The swatch on each row is the page colour that theme actually paints, so the
 * choice can be made by eye rather than by name.
 */
const THEMES = [
  { value: "system", label: "System", hint: "Follow this device", icon: MonitorIcon, swatch: null },
  { value: "light", label: "Light", hint: "White cards, cool page", icon: SunIcon, swatch: "oklch(0.976 0.004 250)" },
  { value: "warm", label: "Warm", hint: "Paper rather than screen", icon: PaletteIcon, swatch: "oklch(0.955 0.012 85)" },
  { value: "dim", label: "Dim", hint: "Soft slate, least glare", icon: PaletteIcon, swatch: "oklch(0.915 0.008 255)" },
  { value: "dark", label: "Dark", hint: "Night shift", icon: MoonIcon, swatch: "oklch(0.17 0.012 258)" },
] as const;

export function ThemeToggle() {
  // The trigger's icon is swapped in CSS, not in React: the theme is unknown
  // while the server renders, and a flag for that would only make the server
  // and the browser disagree on the first paint. The menu's own contents are
  // safe to read `theme` from — they exist only once it has been opened.
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Appearance"
          className="text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <SunIcon className="hidden dark:block" />
          <MoonIcon className="block dark:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {THEMES.map((t) => (
          <DropdownMenuItem
            key={t.value}
            onClick={() => setTheme(t.value)}
            className="flex items-start gap-2"
          >
            {t.swatch ? (
              <span
                aria-hidden
                className="mt-0.5 size-4 shrink-0 rounded-full border border-border"
                style={{ background: t.swatch }}
              />
            ) : (
              <t.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <span className="flex-1">
              <span className="block text-sm">{t.label}</span>
              <span className="block text-xs text-muted-foreground">{t.hint}</span>
            </span>
            <CheckIcon className={cn("mt-0.5 size-4 shrink-0", theme === t.value ? "" : "invisible")} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
