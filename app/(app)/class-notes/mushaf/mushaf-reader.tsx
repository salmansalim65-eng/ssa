"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertTriangleIcon, LoaderIcon, PauseIcon, Volume2Icon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { AyahSection } from "@/lib/class-notes/mushaf-page-189";

export type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * The muṣḥaf page on the right, the class's tafsīr of that whole page on the
 * left, and one ayah lit on both sides at once.
 *
 * The scan is the Arabic. Nothing re-types it, nothing is drawn over the
 * calligraphy but a wash of colour, and no translation is laid on top of it —
 * the translation has its own panel underneath, where it cannot be mistaken
 * for part of the page.
 *
 * An ayah is a LIST of boxes rather than one, because Arabic sets right to
 * left and wraps: an ayah runs to the left end of a line and begins again at
 * the right of the next, so lighting it means lighting each run of a line it
 * occupies — and nothing of its neighbours.
 */
export function MushafReader({
  surah,
  juz,
  pageNumber,
  surahNumber,
  sections,
  boxes,
  imageUrl,
  imageWidth,
  imageHeight,
}: {
  surah: string;
  juz: string;
  pageNumber: number;
  surahNumber: number;
  sections: readonly AyahSection[];
  boxes: Record<string, Box[]>;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const section = sections.find((s) => s.ayah === selected) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,46%)]">
      {/* The class's tafsīr of the whole page — left */}
      <div className="order-2 space-y-3 lg:order-1">
        {sections.map((s) => {
          const on = s.ayah === selected;
          return (
            <button
              key={s.ayah}
              type="button"
              onClick={() => setSelected(on ? null : s.ayah)}
              aria-pressed={on}
              className={cn(
                "block w-full rounded-lg border px-4 py-3 text-right transition-colors",
                on
                  ? "border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/40"
                  : "border-border/70 bg-card hover:bg-muted/50",
              )}
              dir="rtl"
            >
              <h3 className="font-nastaliq text-lg font-bold text-foreground sm:text-xl">
                <span className="ms-2 text-muted-foreground">{toArabicDigits(s.ayah)}</span>
                {s.title}
              </h3>
              <p className="font-nastaliq mt-1 text-base leading-loose font-semibold text-foreground/90 sm:text-lg">
                {s.body}
              </p>
              <p className="font-nastaliq mt-1.5 text-xs text-muted-foreground">
                {s.source}
                {s.spans ? ` — ${s.spans}` : ""}
              </p>
            </button>
          );
        })}

        {/* My own points, kept apart from what the tafsīr says. */}
        <section className="rounded-lg border border-amber-300/70 bg-amber-50/60 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/20" dir="rtl">
          <h3 className="font-nastaliq text-lg font-bold">میرا درسی خلاصہ</h3>
          <p className="font-nastaliq mt-1 text-sm text-muted-foreground">اپنے نکات اور مثال کے لیے جگہ</p>
        </section>

        {section && <AyahPanel section={section} surahNumber={surahNumber} />}
      </div>

      {/* The page itself — right */}
      <div className="order-1 lg:order-2">
        <div className="sticky top-4 rounded-lg border bg-[#fdfcf7] p-2 shadow-xs dark:bg-neutral-900">
          <div className="mb-1.5 flex items-baseline justify-between px-1 text-xs text-muted-foreground" dir="rtl">
            <span className="font-nastaliq">{surah}</span>
            <span className="font-nastaliq">
              صفحہ {toArabicDigits(pageNumber)} · سپارہ: {juz}
            </span>
          </div>
          {imageUrl ? (
            <div className="relative">
              <Image
                src={imageUrl}
                alt={`${surah} — صفحہ ${pageNumber}`}
                width={imageWidth}
                height={imageHeight}
                className="h-auto w-full rounded"
                priority
                unoptimized
              />
              {selected !== null &&
                (boxes[String(selected)] ?? []).map((b, i) => (
                  <span
                    key={i}
                    aria-hidden
                    className="pointer-events-none absolute rounded-[2px] bg-emerald-400/30 mix-blend-multiply dark:bg-emerald-400/25"
                    style={{
                      left: `${b.x0 * 100}%`,
                      top: `${b.y0 * 100}%`,
                      width: `${(b.x1 - b.x0) * 100}%`,
                      height: `${(b.y1 - b.y0) * 100}%`,
                    }}
                  />
                ))}
            </div>
          ) : (
            <p className="rounded border border-dashed p-8 text-center text-sm text-muted-foreground">
              اس صفحے کا عکس ابھی اپلوڈ نہیں ہوا۔
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The chosen ayah's own words, its translation, and its recitation. */
function AyahPanel({ section, surahNumber }: { section: AyahSection; surahNumber: number }) {
  return (
    <section className="rounded-lg border border-emerald-300 bg-emerald-50/70 px-4 py-3 dark:border-emerald-800 dark:bg-emerald-950/30" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-nastaliq text-lg font-bold">منتخب آیت {toArabicDigits(section.ayah)} — ترجمہ</h3>
        <Recitation surahNumber={surahNumber} ayah={section.ayah} />
      </div>
      {section.arabic ? (
        <p className="mt-2 text-xl leading-[2.4] font-medium" lang="ar">
          {section.arabic}
        </p>
      ) : null}
      {section.translation ? (
        <p className="font-nastaliq mt-2 text-base leading-loose font-semibold sm:text-lg">{section.translation}</p>
      ) : (
        <p className="font-nastaliq mt-2 text-sm text-muted-foreground">اس آیت کا ترجمہ ابھی درج نہیں۔</p>
      )}
    </section>
  );
}

/**
 * Yāsir ad-Dawsarī reciting this ayah, and only this ayah.
 *
 * One file per ayah, so it ends where the ayah ends on its own — nothing has
 * to stop it, and nothing else can start. No video, no page turn.
 *
 * The file is fetched by the reader's browser, not by this app, and whether it
 * arrives is between them and the host. So a failure is SAID rather than left
 * as a button that does nothing.
 */
const RECITER_BASE = "https://everyayah.com/data/Yasser_Ad-Dussary_128kbps";

function Recitation({ surahNumber, ayah }: { surahNumber: number; ayah: number }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "failed">("idle");
  const src = `${RECITER_BASE}/${String(surahNumber).padStart(3, "0")}${String(ayah).padStart(3, "0")}.mp3`;

  // A different ayah is a different recording; stop the old one rather than
  // letting two verses sound at once.
  useEffect(() => {
    const el = ref.current;
    return () => {
      el?.pause();
    };
  }, [src]);

  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (state === "playing") {
      el.pause();
      setState("idle");
      return;
    }
    setState("loading");
    el.currentTime = 0;
    void el
      .play()
      .then(() => setState("playing"))
      .catch(() => setState("failed"));
  };

  return (
    <span className="flex items-center gap-2">
      <audio
        ref={ref}
        src={src}
        preload="none"
        onEnded={() => setState("idle")}
        onError={() => setState("failed")}
      />
      <button
        type="button"
        onClick={toggle}
        className="font-nastaliq inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-sm hover:bg-accent"
      >
        {state === "loading" ? (
          <LoaderIcon className="size-4 animate-spin" />
        ) : state === "playing" ? (
          <PauseIcon className="size-4" />
        ) : (
          <Volume2Icon className="size-4" />
        )}
        قرأت
      </button>
      {state === "failed" && (
        <span className="font-nastaliq flex items-center gap-1 text-xs text-destructive">
          <AlertTriangleIcon className="size-3.5" />
          آڈیو دستیاب نہیں
        </span>
      )}
    </span>
  );
}

const AR_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
function toArabicDigits(n: number) {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}
