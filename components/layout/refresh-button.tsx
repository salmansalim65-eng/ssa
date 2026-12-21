"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Fetch this page's figures again, now.
 *
 * The dashboard already refreshes itself when the tab regains focus, which
 * covers coming back from entering a voucher. It does not cover the other
 * reason a figure goes stale: somebody else posted while this page sat open.
 * Nothing on screen says so, and until now the only way to find out was a
 * browser reload, which throws the page away and fetches it all over again.
 *
 * router.refresh() re-runs the server render and leaves client state alone, so
 * a filter typed into a report survives it. The icon spins while the new render
 * is on its way — a refresh with no sign of life reads as a dead button — and
 * once it has run, the tooltip carries the time, which is the question anybody
 * actually has ("am I looking at something old?"). It carries no time before
 * then: the moment the page arrived is the server's to know, and claiming it
 * from the browser's clock is how a server and a browser come to disagree.
 */
export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  const title = refreshedAt ? `Refresh — last refreshed ${refreshedAt}` : "Refresh";

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Refresh"
      title={title}
      disabled={isPending}
      onClick={() =>
        startTransition(() => {
          router.refresh();
          setRefreshedAt(new Date().toLocaleTimeString());
        })
      }
    >
      <RefreshCwIcon className={cn(isPending && "animate-spin")} />
    </Button>
  );
}
