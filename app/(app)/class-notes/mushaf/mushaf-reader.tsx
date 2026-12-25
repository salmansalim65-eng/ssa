"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { AlertTriangleIcon, LoaderIcon, MaximizeIcon, MinimizeIcon, PauseIcon, Volume2Icon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { AyahNote, AyahSection } from "@/lib/class-notes/mushaf-page-189";
import { attributionText, tafsirSource } from "@/lib/class-notes/tafsir-source";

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
  sections,
  boxes,
  imageUrl,
  imageWidth,
  imageHeight,
  cropTop,
  cropBottom,
  initialAyah,
}: {
  surah: string;
  juz: string;
  pageNumber: number;
  sections: readonly AyahSection[];
  boxes: Record<string, Box[]>;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  /** Fractions of the image height hidden at each end — a phone's own bars. */
  cropTop: number;
  cropBottom: number;
  /** An ayah to open lit, so a page can be linked at the ayah it is about. */
  initialAyah?: string | null;
}) {
  // An ayah is identified by "sūra:ayah", not by its number: a page can carry
  // the end of one sūra and the start of the next, and both have an ayah 3.
  const [selected, setSelected] = useState<string | null>(
    initialAyah && sections.some((s) => s.key === initialAyah) ? initialAyah : null,
  );
  const section = sections.find((s) => s.key === selected) ?? null;
  // Whole page by default: a muṣḥaf page is read as a page, and one that
  // overflows the screen has to be scrolled to be taken in at all.
  const [fit, setFit] = useState(true);
  // How much of the image is actually shown, once the phone's bars are off.
  const visible = Math.max(0.0001, 1 - cropTop - cropBottom);
  // The shape of what is shown — the image less the phone's bars. Fitted to
  // the height, the page needs exactly this much width and no more.
  const shownRatio = imageWidth / (imageHeight * visible);

  return (
    <div
      className="grid gap-4 lg:grid-cols-(--mushaf-cols)"
      style={
        {
          // Fitted, the page column is only as wide as the page itself needs,
          // so the width it used to waste beside it goes to the tafsir. The
          // old share is kept as a ceiling, for a screen tall enough that the
          // page would otherwise crowd the notes out.
          "--mushaf-cols": fit
            ? `minmax(0,1fr) min(calc((100vh - 9rem) * ${shownRatio.toFixed(5)} + 1.25rem), 46%)`
            : "minmax(0,1fr) minmax(0,46%)",
        } as CSSProperties
      }
    >
      {/* The class's tafsīr of the whole page — left */}
      <div className="order-2 space-y-3 lg:order-1">
        {/* The chosen ayah heads the column: its words, its translation and
            its recitation are what somebody wants the moment they tap it, and
            under the notes they would be a scroll away. */}
        {section && <AyahPanel section={section} />}

        {sections.map((s) => {
          const on = s.key === selected;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setSelected(on ? null : s.key)}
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
                {s.title ?? `آیت ${toArabicDigits(s.ayah)}`}
              </h3>

              {/* The translation is somebody else's words and the tafsīr is
                  the class's own, so they are not set alike and neither is
                  ever labelled as the other: the translation is quieter,
                  against a rule, and under its own name. */}
              {s.translation ? (
                <div className="mt-1.5 border-e-2 border-emerald-300/70 pe-2.5 dark:border-emerald-800">
                  <span className="font-nastaliq block text-xs text-muted-foreground">ترجمہ</span>
                  <p className="font-nastaliq text-base leading-loose text-muted-foreground sm:text-lg">
                    {s.translation}
                  </p>
                </div>
              ) : null}

              {/* The tafsīr: what the class wrote about THIS ayah, and
                  nothing else. An ayah nobody has taught yet says so — no
                  translation stands in for it and nothing is written in. */}
              <div className="mt-2.5">
                <span className="font-nastaliq block text-xs text-muted-foreground">تفسیر</span>
                {s.body ? (
                  <p className="font-nastaliq text-base leading-loose font-semibold text-foreground/90 sm:text-lg">
                    {s.body}
                  </p>
                ) : s.notes && s.notes.length > 0 ? (
                  <ul className="space-y-2.5">
                    {s.notes.map((n, i) => (
                      <li key={i}>
                        {/* Each passage keeps the mark it was given, in its
                            corner, exactly as on the lesson's own page. */}
                        {noteMark(n) && (
                          <span className="font-nastaliq block text-[15px] leading-[1.9] font-semibold text-foreground/75">
                            {noteMark(n)}
                          </span>
                        )}
                        <p className="font-nastaliq text-base leading-loose font-semibold text-foreground/90 sm:text-lg">
                          {n.body}
                        </p>
                        {/* Which lesson it came from is the same for every
                            passage on the page, so it is not repeated under
                            each one; only what still needs checking is. */}
                        {n.needsVerification && (
                          <span className="font-nastaliq text-xs text-muted-foreground">تصدیق باقی ہے</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="font-nastaliq text-sm text-muted-foreground">تفسیر ابھی درج نہیں</p>
                )}
              </div>

              {s.source || s.spans ? (
                <p className="font-nastaliq mt-1.5 text-xs text-muted-foreground">
                  {s.source}
                  {s.spans ? `${s.source ? " — " : ""}${s.spans}` : ""}
                </p>
              ) : null}
            </button>
          );
        })}

        {/* My own points, kept apart from what the tafsīr says. */}
        <section className="rounded-lg border border-amber-300/70 bg-amber-50/60 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/20" dir="rtl">
          <h3 className="font-nastaliq text-lg font-bold">میرا درسی خلاصہ</h3>
          <p className="font-nastaliq mt-1 text-sm text-muted-foreground">اپنے نکات اور مثال کے لیے جگہ</p>
        </section>
      </div>

      {/* The page itself — right */}
      <div className="order-1 lg:order-2">
        <div className="sticky top-4 rounded-lg border bg-[#fdfcf7] p-2 shadow-xs dark:bg-neutral-900">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground" dir="rtl">
            <span className="font-nastaliq">{surah}</span>
            <span className="flex items-center gap-1">
              <ZoomButton on={fit} onClick={() => setFit(true)} icon={<MinimizeIcon className="size-3.5" />}>
                پورا صفحہ
              </ZoomButton>
              <ZoomButton on={!fit} onClick={() => setFit(false)} icon={<MaximizeIcon className="size-3.5" />}>
                بڑا کریں
              </ZoomButton>
            </span>
            <span className="font-nastaliq">
              صفحہ {toArabicDigits(pageNumber)} · سپارہ: {juz}
            </span>
          </div>
          {imageUrl ? (
            // The window holds the page and nothing else, so the marks — which
            // are placed as percentages — stay on their ayah at any size. An
            // inline-block shrinks to what it holds; a block would stay the
            // column's width while the page shrank away from its left edge,
            // and every mark would drift.
            //
            // The phone's own bars are hidden by making the window shorter
            // than the image and sliding the image up inside it. The stored
            // geometry stays in FULL-image fractions and is mapped onto what
            // is left (`place`), so hiding them never moves a mark.
            <div className={cn("overflow-auto", fit ? "sm:flex sm:justify-end" : "")}>
              <div
                className={cn(
                  "relative inline-block overflow-hidden align-top",
                  // "Whole page" means the whole page. On a wide screen that
                  // is as tall as the screen; on a phone, where the screen is
                  // taller than it is wide, fitting the height would push the
                  // page off the side — so there it is the width that fits.
                  fit ? "w-full sm:h-[calc(100vh-9rem)] sm:w-auto sm:max-w-full" : "w-full",
                )}
                style={{
                  // The window is the page WITHOUT the phone's bars, so its
                  // shape is the image's shape less what is hidden. Giving it
                  // that ratio is what crops the bottom: the image inside is
                  // taller than the window and the overflow is clipped.
                  aspectRatio: `${imageWidth} / ${imageHeight * visible}`,
                }}
              >
                <Image
                  src={imageUrl}
                  alt={`${surah} — صفحہ ${pageNumber}`}
                  width={imageWidth}
                  height={imageHeight}
                  className="block"
                  priority
                  unoptimized
                  // The page is never cropped at the sides and never
                  // stretched. The top is hidden by sliding the image up —
                  // and a percentage margin resolves against the container's
                  // WIDTH, not its height, which is why the image's own
                  // proportions come into the sum. Being proportional, it
                  // holds at every size without being recomputed.
                  style={{
                    width: "100%",
                    height: "auto",
                    marginTop: `-${cropTop * (imageHeight / imageWidth) * 100}%`,
                  }}
                />
                {/* Every ayah on the page is a target, so the page itself is
                    what you press — the notes beside it are a second way in,
                    not the only one. */}
                {sections.map((s) =>
                  (boxes[s.key] ?? []).map((b, i) => {
                    const on = s.key === selected;
                    const at = place(b, cropTop, visible);
                    if (!at) return null;
                    return (
                      <button
                        key={`${s.key}-${i}`}
                        type="button"
                        onClick={() => setSelected(on ? null : s.key)}
                        aria-label={`آیت ${toArabicDigits(s.ayah)}`}
                        aria-pressed={on}
                        className={cn(
                          "absolute rounded-[2px] transition-colors",
                          on
                            ? "bg-emerald-400/30 mix-blend-multiply dark:bg-emerald-400/25"
                            : "bg-transparent hover:bg-emerald-400/10",
                        )}
                        style={at}
                      />
                    );
                  }),
                )}
              </div>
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

/** A passage's corner mark: the draft's own, else the tafsīr it names. */
function noteMark(n: AyahNote): string | null {
  if (n.sourceLabel?.trim()) return n.sourceLabel.trim();
  const a = tafsirSource(n.body);
  return a ? attributionText(a) : null;
}

/** The chosen ayah's own words, its translation, and its recitation. */
function AyahPanel({ section }: { section: AyahSection }) {
  return (
    <section className="rounded-lg border border-emerald-300 bg-emerald-50/70 px-4 py-3 dark:border-emerald-800 dark:bg-emerald-950/30" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-nastaliq text-lg font-bold">منتخب آیت {toArabicDigits(section.ayah)} — ترجمہ</h3>
        <Recitation surahNumber={section.surahNumber} ayah={section.ayah} />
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

/**
 * A box measured on the WHOLE image, placed inside the window that is left
 * once the phone's bars are hidden. A box that falls entirely inside a hidden
 * band is not drawn at all.
 */
function place(
  b: Box,
  cropTop: number,
  visible: number,
): { left: string; top: string; width: string; height: string } | null {
  const y0 = (b.y0 - cropTop) / visible;
  const y1 = (b.y1 - cropTop) / visible;
  if (y1 <= 0 || y0 >= 1) return null;
  const top = Math.max(0, y0);
  const bottom = Math.min(1, y1);
  return {
    left: `${b.x0 * 100}%`,
    top: `${top * 100}%`,
    width: `${(b.x1 - b.x0) * 100}%`,
    height: `${(bottom - top) * 100}%`,
  };
}

/** The two ways to look at the page: all of it, or close up. */
function ZoomButton({
  on,
  onClick,
  icon,
  children,
}: {
  on: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "font-nastaliq inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors",
        on ? "border-emerald-400 bg-emerald-50 text-foreground dark:bg-emerald-950/40" : "bg-card hover:bg-accent",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

const AR_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
function toArabicDigits(n: number) {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}
