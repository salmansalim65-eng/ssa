"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  DownloadCloudIcon,
  Loader2Icon,
  LogOutIcon,
  NotebookPenIcon,
} from "lucide-react";

import {
  chooseNotebook,
  disconnectOnenote,
  importFromOnenote,
  onenoteConsentUrl,
  onenoteNotebooks,
  type OnenoteStatus,
} from "@/features/notes/onenote";
import { openOutsideFrame } from "@/lib/leave-frame";
import { resumeNote } from "@/lib/notes/resume-note";
import { cn } from "@/lib/utils";

/**
 * The one button that brings a personal OneNote notebook in.
 *
 * It is three short steps and it says where it is in them: join the Microsoft
 * account, pick the notebook, bring it in. Nothing happens to OneNote itself —
 * the connection can only read — and nothing happens here until the button is
 * pressed.
 */
export function OnenoteCard({ status, said }: { status: OnenoteStatus; said?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [books, setBooks] = useState<{ id: string; displayName: string }[] | null>(null);
  const [note, setNote] = useState<string | null>(said ?? null);
  const [bad, setBad] = useState(false);
  const [report, setReport] = useState<string[] | null>(null);
  const [locked, setLocked] = useState<string[] | null>(null);
  // Kept only when the browser refused to go: the person is given the address
  // to press themselves rather than a button that does nothing.
  const [signInUrl, setSignInUrl] = useState<string | null>(null);

  const fail = (m: string) => {
    setBad(true);
    setNote(m);
  };
  const ok = (m: string) => {
    setBad(false);
    setNote(m);
  };

  const connect = () =>
    start(async () => {
      setSignInUrl(null);
      const r = await onenoteConsentUrl();
      if (r.error || !r.url) return fail(r.error ?? "نہیں کھلا");
      // SSA opens each page of the menu inside a frame, and Microsoft's sign in
      // refuses to be drawn inside one — it would show a blank broken page.
      // So the WHOLE window goes, and Microsoft sends it back to My Notes.
      if (!openOutsideFrame(r.url)) {
        setSignInUrl(r.url);
        fail("براؤزر نے نیا صفحہ کھلنے نہیں دیا — نیچے دیے لنک پر دبائیں");
      }
    });

  const pick = () =>
    start(async () => {
      const r = await onenoteNotebooks();
      if (r.error) return fail(r.error);
      setBooks(r.notebooks ?? []);
      if (!r.notebooks?.length) fail("اس اکاؤنٹ میں کوئی نوٹ بک نہیں ملی");
    });

  const choose = (id: string, name: string) =>
    start(async () => {
      const r = await chooseNotebook(id, name);
      if (r.error) return fail(r.error);
      setBooks(null);
      ok(`نوٹ بک منتخب: ${name}`);
      router.refresh();
    });

  const bring = () =>
    start(async () => {
      setReport(null);
      setLocked(null);
      const r = await importFromOnenote();
      if (r.error) return fail(r.error);
      const counted =
        `${r.sections} سیکشن — نئے صفحے ${r.created}، تازہ ہوئے ${r.updated}، ` +
        `پہلے جیسے ${r.unchanged}، آپ کے اپنے ترمیم شدہ چھوڑ دیے ${r.kept}` +
        (r.files ? `، تصویریں/فائلیں ${r.files}` : "");
      // A pause is not a failure, so it is not shown as one: what came in is
      // counted as usual, and under it, what to do next.
      ok(r.paused ? `${counted} — ابھی رکا ہے۔ ${resumeNote(r.resumeAfterSeconds)}` : counted);
      setLocked(r.locked.length ? r.locked : null);
      setReport(r.left.length ? r.left : null);
      router.refresh();
    });

  const leave = () =>
    start(async () => {
      const r = await disconnectOnenote();
      if (r.error) return fail(r.error);
      ok("رابطہ ختم کر دیا");
      router.refresh();
    });

  return (
    <section className="rounded-lg border bg-card p-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-nastaliq flex items-center gap-2 text-lg font-bold">
          <NotebookPenIcon className="size-4" />
          OneNote سے نوٹس لائیں
        </h2>
        {status.connected && status.account && (
          <span className="text-xs text-muted-foreground" dir="ltr">
            {status.account}
          </span>
        )}
      </div>

      <p className="font-nastaliq mt-1 text-sm text-muted-foreground">
        آپ اپنے ذاتی Microsoft اکاؤنٹ میں خود داخل ہوں گے اور نوٹ بک منتخب کریں گے۔ OneNote میں کچھ نہیں بدلتا — اجازت
        صرف پڑھنے کی ہے۔ دوبارہ دبانے سے صفحے دہرے نہیں ہوتے، اور جو صفحہ آپ نے یہاں بدل لیا ہو وہ جوں کا توں رہتا ہے۔
      </p>

      {!status.configured && (
        <p className="font-nastaliq mt-3 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
          پہلے Microsoft ایپ رجسٹریشن درکار ہے (MS_CLIENT_ID اور MS_CLIENT_SECRET)۔
        </p>
      )}
      {!status.schemaReady && (
        <p className="font-nastaliq mt-1.5 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
          ڈیٹابیس میں مائگریشن ۰۱۶۵ ابھی نہیں لگی۔
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!status.connected ? (
          <button
            type="button"
            onClick={connect}
            disabled={busy || !status.configured}
            className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {busy ? <Loader2Icon className="size-4 animate-spin" /> : <NotebookPenIcon className="size-4" />}
            Microsoft سے جڑیں
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={pick}
              disabled={busy}
              className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-60"
            >
              {busy ? <Loader2Icon className="size-4 animate-spin" /> : <NotebookPenIcon className="size-4" />}
              {status.notebookName ? `نوٹ بک: ${status.notebookName}` : "نوٹ بک منتخب کریں"}
            </button>
            <button
              type="button"
              onClick={bring}
              disabled={busy || !status.notebookId}
              className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {busy ? <Loader2Icon className="size-4 animate-spin" /> : <DownloadCloudIcon className="size-4" />}
              نوٹس لائیں
            </button>
            <button
              type="button"
              onClick={leave}
              disabled={busy}
              className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
            >
              <LogOutIcon className="size-3.5" />
              رابطہ ختم کریں
            </button>
          </>
        )}
      </div>

      {books && books.length > 0 && (
        <ul className="mt-3 space-y-1">
          {books.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => choose(b.id, b.displayName)}
                disabled={busy}
                className={cn(
                  "font-nastaliq w-full rounded-md border px-3 py-1.5 text-right text-sm hover:bg-accent",
                  b.id === status.notebookId && "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30",
                )}
              >
                {b.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}

      {note && (
        <p
          className={cn(
            "font-nastaliq mt-3 flex items-start gap-1.5 text-sm",
            bad ? "text-destructive" : "text-foreground/80",
          )}
        >
          {bad ? (
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          )}
          {note}
        </p>
      )}

      {/* Sections the person locked with a password in OneNote. They are not a
          failure and not a thing to fix here: OneNote will not open them for
          anybody, so they simply stay where they are — said plainly, so nobody
          wonders later where those notes went. */}
      {locked && (
        <div className="mt-2 rounded-md border bg-muted/50 px-3 py-2">
          <p className="font-nastaliq text-xs font-semibold">
            یہ سیکشن OneNote میں پاس ورڈ سے بند ہیں، اس لیے نہیں آئے — یہ وہیں رہیں گے:
          </p>
          <ul className="font-nastaliq mt-1 space-y-0.5 text-xs text-muted-foreground">
            {locked.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {signInUrl && (
        <p className="mt-2">
          <a
            href={signInUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-nastaliq text-sm text-primary underline underline-offset-2"
          >
            Microsoft کے صفحے پر جائیں
          </a>
        </p>
      )}

      {report && (
        <div className="mt-2 rounded-md border border-amber-300/70 bg-amber-50/60 px-3 py-2 dark:border-amber-800/60 dark:bg-amber-950/20">
          <p className="font-nastaliq text-xs font-semibold">جو ساتھ نہیں آ سکا:</p>
          <ul className="font-nastaliq mt-1 space-y-0.5 text-xs text-muted-foreground">
            {report.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {status.lastError && !note && (
        <p className="font-nastaliq mt-3 text-sm text-destructive">پچھلی بار: {status.lastError}</p>
      )}
    </section>
  );
}
