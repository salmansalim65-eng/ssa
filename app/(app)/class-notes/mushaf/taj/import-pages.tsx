"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DownloadIcon, LoaderIcon } from "lucide-react";

import { importTajPages } from "@/features/class-notes/mushaf-import";
import { PAGES_PER_RUN, TAJ_FIRST_PAGE, TAJ_LAST_PAGE } from "@/lib/class-notes/taj-edition";

/**
 * Bring a run of pages in.
 *
 * A run at a time, never the whole muṣḥaf on one press: each page is a file
 * fetched, copied into private storage and recorded, and five hundred of those
 * in one request is a request that dies halfway with no way to tell what got
 * through. A short run finishes, says which pages are in, and can be pressed
 * again.
 */
export function ImportPages({ suggestFrom }: { suggestFrom: number }) {
  const router = useRouter();
  const [from, setFrom] = useState(String(suggestFrom));
  const [to, setTo] = useState(String(Math.min(TAJ_LAST_PAGE, suggestFrom + 2)));
  const [said, setSaid] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const run = () => {
    setSaid(null);
    start(async () => {
      const r = await importTajPages(Number(from), Number(to));
      if (r.error) {
        setSaid(r.error);
        return;
      }
      const ok = r.done.length ? `صفحے درآمد ہوئے: ${r.done.join("، ")}` : "کوئی صفحہ درآمد نہیں ہوا";
      const bad = r.failed.length
        ? ` — ناکام: ${r.failed.map((f) => `${f.page} (${f.why})`).join("، ")}`
        : "";
      setSaid(ok + bad);
      router.refresh();
    });
  };

  return (
    <div className="rounded-lg border bg-card p-4" dir="rtl">
      <h2 className="font-nastaliq text-lg font-bold">صفحات درآمد کریں</h2>
      <p className="font-nastaliq mt-1 text-sm text-muted-foreground">
        ایک بار میں زیادہ سے زیادہ {PAGES_PER_RUN} صفحے۔ صفحے {TAJ_FIRST_PAGE} سے {TAJ_LAST_PAGE} تک۔ جو صفحہ پہلے سے
        موجود ہو وہ دوبارہ لکھ دیا جائے گا۔
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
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
          {busy ? <LoaderIcon className="size-4 animate-spin" /> : <DownloadIcon className="size-4" />}
          درآمد کریں
        </button>
      </div>
      {said && <p className="font-nastaliq mt-3 text-sm">{said}</p>}
    </div>
  );
}
