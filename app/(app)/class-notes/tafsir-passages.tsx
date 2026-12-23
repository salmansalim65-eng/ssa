import type { TafsirNote } from "@/lib/class-notes/tafsir-source";
import { cn } from "@/lib/utils";

/** Urdu at reading size: large, with the room between lines nastaʿlīq needs. */
export const URDU_READING = "font-nastaliq text-[22px] leading-[2.4] md:text-[26px]";

/**
 * A tafsīr note, one block to a passage, its source in full in the top right
 * corner — where an Urdu reader's eye starts. A shared passage is written once
 * and names the tafsīrs that share it.
 */
export function TafsirPassages({ note }: { note: TafsirNote }) {
  return (
    <div className="space-y-3" dir="rtl">
      {note.passages.map((p, i) => (
        <div key={i} className="rounded-lg border border-border/70 bg-card px-3 pt-2 pb-3 text-right sm:px-4">
          {p.label && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={cn(
                  "font-nastaliq rounded-md px-2.5 text-[15px] leading-[2.1]",
                  "bg-emerald-600/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
                )}
              >
                {p.label}
              </span>
              {p.names.length > 0 && (
                <span className="font-nastaliq text-[15px] leading-[2.1] text-muted-foreground">{p.names.join("، ")}</span>
              )}
            </div>
          )}
          <p className={cn(URDU_READING, "whitespace-pre-wrap text-foreground")}>{p.text}</p>
        </div>
      ))}
    </div>
  );
}
