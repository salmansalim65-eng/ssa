"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { revokeAssistantToken } from "@/features/class-notes/actions";

export function CopyUrl({ url }: { url: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2">
      <code className="min-w-0 flex-1 truncate text-sm">{url}</code>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Copied"))}
      >
        <CopyIcon /> Copy
      </Button>
    </div>
  );
}

export function StopButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!confirm("Stop this connection? Sara will need to connect again.")) return;
        start(async () => {
          const r = await revokeAssistantToken(id);
          if (r.error !== undefined) return void toast.error(r.error);
          router.refresh();
        });
      }}
    >
      Stop
    </Button>
  );
}
