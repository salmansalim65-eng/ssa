"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { uploadMushafPage } from "@/features/class-notes/mushaf-actions";

/**
 * Put this page's scan up, from the person's own copy.
 *
 * The image's own pixel size is read HERE, in the browser, and sent with it:
 * the server would have to decode the file to learn it, and the browser has
 * already decoded it to show the person what they picked.
 */
export function UploadPageScan({ pageNumber, replacing }: { pageNumber: number; replacing: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement | null>(null);
  const [pending, start] = useTransition();
  const [name, setName] = useState<string | null>(null);

  const send = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const fd = new FormData();
      fd.set("file", file);
      fd.set("width", String(img.naturalWidth));
      fd.set("height", String(img.naturalHeight));
      start(async () => {
        const r = await uploadMushafPage(pageNumber, fd);
        if ("error" in r) return void toast.error(r.error);
        toast.success("صفحہ اپلوڈ ہو گیا");
        setName(null);
        router.refresh();
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error("یہ تصویر کھلی نہیں");
    };
    img.src = url;
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setName(f.name);
          send(f);
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => input.current?.click()}>
        <UploadIcon />
        {pending ? "اپلوڈ ہو رہا ہے…" : replacing ? "صفحہ بدلیں" : "صفحے کا عکس اپلوڈ کریں"}
      </Button>
      {name && <span className="text-xs text-muted-foreground">{name}</span>}
    </div>
  );
}
