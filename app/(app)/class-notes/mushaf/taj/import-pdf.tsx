"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUpIcon, LoaderIcon } from "lucide-react";

import { recordTajPdfPage, tajPageFolder } from "@/features/class-notes/mushaf-pdf-import";
import { createClient } from "@/lib/supabase/client";
import { TAJ_FIRST_PAGE, TAJ_LAST_PAGE } from "@/lib/class-notes/taj-edition";

/** The Taj sixteen-line PDF has this many pages; another file is another book. */
const PDF_PAGES = 558;
/** How wide a stored page is. Enough to read the ḥarakāt at full size. */
const WIDTH = 1250;
/** Pages per press. Each one is rendered, squeezed and uploaded. */
const PER_RUN = 25;

type Said = { text: string; bad?: boolean };

/**
 * Bring pages in from the teacher's own copy of the PDF.
 *
 * The file never leaves their machine: it is opened in the browser, each page
 * is drawn there, and only the finished picture of that page is sent — so the
 * book is not uploaded anywhere, and nothing of it is committed.
 *
 * A run at a time, never the whole muṣḥaf on one press, and the count of what
 * went through is on screen as it goes: a run that is interrupted has still
 * done the pages it reported.
 */
export function ImportPdf({ suggestFrom }: { suggestFrom: number }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState(String(suggestFrom));
  const [to, setTo] = useState(String(Math.min(TAJ_LAST_PAGE, suggestFrom + PER_RUN - 1)));
  const [said, setSaid] = useState<Said | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const run = () => {
    setSaid(null);
    const pdf = file;
    if (!pdf) {
      setSaid({ text: "پہلے مصحف کی PDF منتخب کریں", bad: true });
      return;
    }
    const first = Math.max(TAJ_FIRST_PAGE, Math.floor(Number(from)));
    const last = Math.min(TAJ_LAST_PAGE, Math.floor(Number(to)));
    if (!(first <= last)) {
      setSaid({ text: "صفحہ نمبر درست نہیں", bad: true });
      return;
    }
    if (last - first + 1 > PER_RUN) {
      setSaid({ text: `ایک بار میں زیادہ سے زیادہ ${PER_RUN} صفحے`, bad: true });
      return;
    }

    start(async () => {
      const supabase = createClient();
      const folder = await tajPageFolder();
      const pdfjs = await import("pdfjs-dist");
      // The worker is served from the same package; without this it tries to
      // fetch one from a CDN the browser may not be allowed to reach.
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();

      let doc;
      try {
        doc = await pdfjs.getDocument({ data: await pdf.arrayBuffer() }).promise;
      } catch (e) {
        setSaid({ text: `PDF نہیں کھلی: ${(e as Error).message}`, bad: true });
        return;
      }
      if (doc.numPages !== PDF_PAGES) {
        setSaid({
          text: `یہ وہ نسخہ نہیں: تاج ۱۶ سطری کی PDF میں ${PDF_PAGES} صفحے ہوتے ہیں، اس میں ${doc.numPages}۔ آیات کی حدیں اسی نسخے کی ہیں، کسی اور فائل پر نشان غلط جگہ لگیں گے۔`,
          bad: true,
        });
        return;
      }

      const done: number[] = [];
      const failed: { page: number; why: string }[] = [];

      for (let page = first; page <= last; page++) {
        setAt(`صفحہ ${page}`);
        try {
          const p = await doc.getPage(page);
          const base = p.getViewport({ scale: 1 });
          const viewport = p.getViewport({ scale: WIDTH / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("canvas نہیں بنا");
          // The scan is bilevel; anything behind it would show through.
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await p.render({ canvas, canvasContext: ctx, viewport }).promise;

          const blob = await new Promise<Blob | null>((ok) =>
            canvas.toBlob(ok, "image/webp", 0.92),
          );
          if (!blob) throw new Error("عکس نہیں بنا");

          // Straight into private storage from here. A page of scanned
          // calligraphy is half a megabyte, and half a megabyte through a
          // server action is a request that gives up on a slow line.
          const { error: upErr } = await supabase.storage
            .from("mushaf")
            .upload(`${folder}/${page}.webp`, blob, {
              contentType: "image/webp",
              upsert: true,
            });
          if (upErr) throw new Error(upErr.message);

          const r = await recordTajPdfPage(page, canvas.width, canvas.height);
          if (r.error) throw new Error(r.error);
          done.push(page);
        } catch (e) {
          failed.push({ page, why: (e as Error).message });
        }
      }

      setAt(null);
      const ok = done.length ? `صفحے درآمد ہوئے: ${done.join("، ")}` : "کوئی صفحہ درآمد نہیں ہوا";
      const bad = failed.length
        ? ` — رہ گئے: ${failed.map((f) => `${f.page} (${f.why})`).join("، ")}`
        : "";
      setSaid({ text: ok + bad, bad: done.length === 0 });
      if (done.length) {
        setFrom(String(Math.min(TAJ_LAST_PAGE, last + 1)));
        setTo(String(Math.min(TAJ_LAST_PAGE, last + PER_RUN)));
      }
      router.refresh();
    });
  };

  return (
    <div className="rounded-lg border bg-card p-4" dir="rtl">
      <h2 className="font-nastaliq text-lg font-bold">PDF سے صفحات درآمد کریں</h2>
      <p className="font-nastaliq mt-1 text-sm text-muted-foreground">
        تاج کمپنی ۱۶ سطری کی اپنی PDF منتخب کریں۔ فائل آپ ہی کے کمپیوٹر پر رہتی ہے — صفحہ یہیں بنتا ہے اور صرف اسی صفحے کی
        تصویر محفوظ ہوتی ہے۔ ایک بار میں زیادہ سے زیادہ {PER_RUN} صفحے؛ جو صفحہ پہلے سے موجود ہو وہ دوبارہ لکھ دیا جائے گا۔
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setSaid(null);
          }}
          className="font-nastaliq max-w-full text-sm file:mr-2 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
        />
        <label className="text-sm">
          <span className="font-nastaliq block text-muted-foreground">سے</span>
          <input
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            inputMode="numeric"
            className="mt-1 w-24 rounded-md border bg-background px-2 py-1"
          />
        </label>
        <label className="text-sm">
          <span className="font-nastaliq block text-muted-foreground">تک</span>
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            inputMode="numeric"
            className="mt-1 w-24 rounded-md border bg-background px-2 py-1"
          />
        </label>
        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {busy ? <LoaderIcon className="size-4 animate-spin" /> : <FileUpIcon className="size-4" />}
          درآمد کریں
        </button>
        {busy && at && <span className="font-nastaliq text-sm text-muted-foreground">{at}</span>}
      </div>

      {said && (
        <p className={`font-nastaliq mt-3 text-sm ${said.bad ? "text-destructive" : ""}`}>{said.text}</p>
      )}
    </div>
  );
}
