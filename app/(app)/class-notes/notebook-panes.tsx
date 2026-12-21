"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The notebook's two panes, with the topic list foldable away.
 *
 * The topic list earns its 260px while you are moving between topics and gets
 * in the way while you are reading one — a tafsir note in Urdu wants the width.
 * So it folds, and the choice is remembered per browser.
 *
 * It is remembered through useSyncExternalStore rather than an effect: the
 * server has no localStorage, so reading it while rendering would make the
 * server and the browser disagree, and reading it in an effect is a setState
 * in an effect. This hook exists for exactly this — a server snapshot of
 * "open", the browser's own answer once it has hydrated.
 */
const KEY = "ssa.class-notes.topics-hidden";

let listeners: (() => void)[] = [];

function subscribe(onChange: () => void) {
  listeners.push(onChange);
  return () => {
    listeners = listeners.filter((l) => l !== onChange);
  };
}

/** A boolean, so React's own comparison ends the render loop. */
function getSnapshot() {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    // Private windows and blocked site data throw rather than return null.
    return false;
  }
}

function setHidden(next: boolean) {
  try {
    window.localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // Not being able to remember it is no reason not to fold it.
  }
  for (const l of listeners) l();
}

export function NotebookPanes({
  topics,
  notes,
  borderColour,
}: {
  /** The topic list — the right-hand pane that folds. */
  topics: ReactNode;
  /** The chosen topic's notes. */
  notes: ReactNode;
  borderColour: string;
}) {
  const hidden = useSyncExternalStore(subscribe, getSnapshot, () => false);

  return (
    <div
      className={cn(
        "relative grid min-h-[70vh] overflow-hidden rounded-b-lg rounded-tr-lg border-t-4 bg-card shadow-xs",
        hidden ? "md:grid-cols-[minmax(0,1fr)]" : "md:grid-cols-[minmax(0,1fr)_260px]",
      )}
      style={{ borderTopColor: borderColour }}
    >
      {!hidden && (
        <aside className="order-first border-b bg-muted/40 md:order-last md:border-b-0 md:border-l">
          <div className="flex justify-end border-b px-2 py-1">
            <button
              type="button"
              onClick={() => setHidden(true)}
              aria-label="Hide topics"
              title="Hide topics — gives the notes the full width"
              className="rounded p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <PanelRightCloseIcon className="size-4" />
            </button>
          </div>
          {topics}
        </aside>
      )}

      <main
        className={cn(
          "min-w-0 p-4 sm:p-6",
          // Folded away, the button that brings it back sits over this corner —
          // and these notes are right-to-left, so that corner is where the first
          // line starts. Keep clear of it.
          hidden && "pr-12 sm:pr-14",
        )}
        style={{
          backgroundImage:
            "linear-gradient(to right, transparent 0, transparent 3px, rgb(239 68 68 / .35) 3px, rgb(239 68 68 / .35) 4px, transparent 4px), repeating-linear-gradient(to bottom, transparent 0, transparent 31px, rgb(59 130 246 / .13) 31px, rgb(59 130 246 / .13) 32px)",
        }}
      >
        {notes}
      </main>

      {hidden && (
        // Pinned to the corner it folded into, so bringing it back is where
        // sending it away was.
        <button
          type="button"
          onClick={() => setHidden(false)}
          aria-label="Show topics"
          title="Show topics"
          className="absolute top-2 right-2 z-10 rounded-md border bg-card p-1.5 text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-foreground"
        >
          <PanelRightOpenIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
