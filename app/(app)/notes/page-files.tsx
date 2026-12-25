"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  FileTextIcon,
  ImageIcon,
  Loader2Icon,
  PaperclipIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";

import {
  deletePageFile,
  loadPageFiles,
  noteFileFolder,
  recordPageFile,
} from "@/features/notes/files";
import { BUCKET, MAX_FILE_BYTES, type NoteFile } from "@/lib/notes/file-store";
import { createClient } from "@/lib/supabase/client";

/**
 * What a page carries besides its words: the pictures that came with it, and
 * the files attached to it here.
 *
 * A handwritten page cannot be read as text — OneNote keeps handwriting as
 * ink, and nothing may be changed inside OneNote to help — so those pages are
 * saved out as PDF by hand and attached here. That is the same button, the
 * same storage and the same privacy as the pictures the import brings.
 *
 * The bytes go straight from this machine to private storage: a scan of a
 * passport has no business passing through the app's server, and a page's
 * picture is shown through a link signed for an hour, never a lasting address.
 */
const size = (n: number) =>
  n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function PageFiles({ pageId }: { pageId: string }) {
  const [files, setFiles] = useState<NoteFile[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(() => {
    void loadPageFiles(pageId).then(setFiles);
  }, [pageId]);

  // The list is fetched once for the page this is mounted on. Opening another
  // page mounts another one (see the key where it is used), so there is no
  // state here to reset and no cascade to start.
  useEffect(() => {
    reload();
  }, [reload]);

  const attach = (chosen: FileList | null) => {
    const file = chosen?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setSaid("File is larger than 50 MB");
      return;
    }
    start(async () => {
      setSaid(null);
      const { folder, error } = await noteFileFolder();
      if (!folder) return setSaid(error ?? "No place to store it");
      const clean = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
      const path = `${folder}/${pageId}/${Date.now()}-${clean}`;
      const supabase = createClient();
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
      if (upErr) return setSaid(upErr.message);
      const r = await recordPageFile({
        pageId,
        path,
        name: file.name,
        contentType: file.type || null,
        sizeBytes: file.size,
      });
      if (r.error) return setSaid(r.error);
      if (input.current) input.current.value = "";
      reload();
    });
  };

  const drop = (id: string, name: string) => {
    if (!confirm(`"${name}" will be removed. Are you sure?`)) return;
    start(async () => {
      const r = await deletePageFile(id);
      if (r.error) return setSaid(r.error);
      reload();
    });
  };

  const images = (files ?? []).filter((f) => f.kind === "image");
  const others = (files ?? []).filter((f) => f.kind !== "image");

  return (
    <section className="rounded-lg border bg-card/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <PaperclipIcon className="size-3.5" />
          Pictures and files
          {files && files.length > 0 && <span className="text-muted-foreground">({files.length})</span>}
        </h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs hover:bg-accent">
          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <UploadIcon className="size-3.5" />}
          Attach a PDF or picture
          <input
            ref={input}
            type="file"
            accept="application/pdf,image/*"
            className="hidden"
            onChange={(e) => attach(e.target.files)}
            disabled={busy}
          />
        </label>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        Only you can see these. For a handwritten page, save it from OneNote as a PDF and attach it here.
      </p>

      {files === null ? (
        <p className="mt-2 text-xs text-muted-foreground">opening…</p>
      ) : files.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">No pictures or files on this page yet.</p>
      ) : (
        <>
          {images.length > 0 && (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {images.map((f) => (
                <li key={f.id} className="group relative overflow-hidden rounded-md border bg-background">
                  {f.url ? (
                    <a href={f.url} target="_blank" rel="noopener noreferrer">
                      {/* The address is signed and short-lived, so it is not
                          run through the image optimiser, which would cache
                          it for everyone who asks. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.url} alt={f.name} className="h-28 w-full object-cover" loading="lazy" />
                    </a>
                  ) : (
                    <div className="flex h-28 items-center justify-center text-muted-foreground">
                      <ImageIcon className="size-5" />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-1 px-2 py-1">
                    <span className="truncate text-[11px] text-muted-foreground" dir="auto">
                      {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => drop(f.id, f.name)}
                      className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
                      aria-label="Remove"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {others.length > 0 && (
            <ul className="mt-2 divide-y rounded-md border">
              {others.map((f) => (
                <li key={f.id} className="flex items-center gap-2 px-2.5 py-1.5">
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  {f.url ? (
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate text-xs hover:underline"
                      dir="auto"
                    >
                      {f.name}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-xs" dir="auto">
                      {f.name}
                    </span>
                  )}
                  <span className="shrink-0 text-[11px] text-muted-foreground">{size(f.sizeBytes)}</span>
                  <button
                    type="button"
                    onClick={() => drop(f.id, f.name)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label="Remove"
                  >
                    <Trash2Icon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {said && <p className="mt-2 text-xs text-destructive">{said}</p>}
    </section>
  );
}
