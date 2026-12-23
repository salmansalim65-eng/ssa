"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { juzLabel, surahName } from "@/lib/class-notes/surahs";
import {
  ARABIC_EDITION,
  TAJ_EDITION,
  TAJ_FIRST_PAGE,
  TAJ_LAST_PAGE,
  URDU_EDITION,
  URDU_TRANSLATOR,
  arabicUrl,
  paraOf,
  urduUrl,
} from "@/lib/class-notes/taj-edition";
import { TAJ_PDF_SOURCE, pdfBoxes } from "@/lib/class-notes/taj-pdf";

const BUCKET = "mushaf";

type Verse = { chapter: number; verse: number; text: string };

/**
 * The whole Arabic text and the whole Urdu translation, fetched once.
 *
 * A page comes in on its own request, and each one needing the entire Qur'an
 * again would make an import of five hundred pages five hundred downloads of
 * the same two files. The promise is kept on the process, so the second page
 * onwards finds it already there.
 */
type Text = { arabic: Map<string, string>; urdu: Map<string, string> };
const held = globalThis as unknown as { __mushafText?: Promise<Text> };

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} — ${url}`);
  return (await res.json()) as T;
}

function loadText(): Promise<Text> {
  held.__mushafText ??= (async () => {
    const [ar, ur] = await Promise.all([
      fetchJson<Verse[] | { quran: Verse[] }>(arabicUrl()),
      fetchJson<Verse[] | { quran: Verse[] }>(urduUrl()),
    ]);
    const rows = (v: Verse[] | { quran: Verse[] }) => (Array.isArray(v) ? v : v.quran);
    const index = (v: Verse[]) => new Map(v.map((r) => [`${r.chapter}:${r.verse}`, r.text]));
    return { arabic: index(rows(ar)), urdu: index(rows(ur)) };
  })().catch((e) => {
    // A failed fetch must not be remembered as the answer for the rest of the
    // process's life; the next page tries again.
    held.__mushafText = undefined;
    throw e;
  });
  return held.__mushafText;
}

async function companyId() {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("core").rpc("current_company_id");
  if (error || !data) throw new Error("No active company");
  return data as string;
}

/**
 * Where a page of this edition is kept. One path per page, so a re-import
 * replaces the bytes instead of leaving the old ones behind with nobody to
 * read them — and a path this side works out for itself, never one the browser
 * hands over, so a page can only ever be pointed at its own company's object.
 */
export async function tajPageFolder(): Promise<string> {
  await requirePermission("class_notes", "edit");
  return `${await companyId()}/${TAJ_EDITION}`;
}

/**
 * Record one page rendered from the Taj PDF.
 *
 * The rendering happens in the browser, because the PDF is the teacher's own
 * file and it stays on their machine: nothing uploads it anywhere. The picture
 * of the page goes from there straight into the company's private storage —
 * it never passes through here, because a request body big enough for a page
 * of scanned calligraphy is a request that fails on a slow line. What comes
 * here is the page's record, carrying the ayah geometry measured for that
 * page. A page with no checked geometry is refused rather than stored blank —
 * an unmarked page would light nothing and look broken.
 */
export async function recordTajPdfPage(
  page: number,
  width: number,
  height: number,
): Promise<{ ok?: true; error?: string }> {
  await requirePermission("class_notes", "edit");

  if (!Number.isInteger(page) || page < TAJ_FIRST_PAGE || page > TAJ_LAST_PAGE) {
    return { error: "صفحہ نمبر درست نہیں" };
  }
  if (!(width > 0 && height > 0)) return { error: "عکس کا ناپ نہیں ملا" };

  const measured = pdfBoxes(page);
  if (!measured) return { error: "اس صفحے کی آیات کی جانچی ہوئی حدیں موجود نہیں" };
  const { boxes, order } = measured;

  const supabase = await createClient();
  const company = await companyId();

  let text: Text;
  try {
    text = await loadText();
  } catch (e) {
    return { error: `ترجمہ نہیں ملا: ${(e as Error).message}` };
  }

  // The row must not point at an object that is not there: the upload happened
  // in the browser and may have failed after it said it had not.
  const path = `${company}/${TAJ_EDITION}/${page}.webp`;
  const { data: found, error: lookErr } = await supabase.storage
    .from(BUCKET)
    .list(`${company}/${TAJ_EDITION}`, { search: `${page}.webp`, limit: 1 });
  if (lookErr) return { error: lookErr.message };
  if (!found?.some((f) => f.name === `${page}.webp`)) return { error: "عکس اسٹوریج میں نہیں ملا" };

  const surahs = [...new Set(order.map((k) => Number(k.split(":")[0])))];

  const { error: rowErr } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .upsert(
      {
        company_id: company,
        edition: TAJ_EDITION,
        page_number: page,
        image_path: path,
        image_width: width,
        image_height: height,
        ayah_boxes: boxes,
        ayah_keys: order,
        surah_label: surahs.map(surahName).join(" · "),
        juz_label: juzLabel(paraOf(page)),
        source: TAJ_PDF_SOURCE,
        // A page rendered from the PDF has no phone bars to hide.
        crop_top: 0,
        crop_bottom: 0,
      },
      { onConflict: "company_id,edition,page_number" },
    );
  if (rowErr) return { error: rowErr.message };

  const verses = order.map((key) => {
    const [s, a] = key.split(":").map(Number);
    return {
      surah: s,
      ayah: a,
      text_arabic: text.arabic.get(key) ?? null,
      translation_ur: text.urdu.get(key) ?? null,
      translation_source: `${URDU_TRANSLATOR} · ${URDU_EDITION} / ${ARABIC_EDITION}`,
    };
  });
  const { error: ayahErr } = await supabase
    .schema("core")
    .from("mushaf_ayahs")
    .upsert(verses, { onConflict: "surah,ayah" });
  if (ayahErr) return { error: ayahErr.message };

  revalidatePath(`/class-notes/mushaf/taj/${page}`);
  return { ok: true };
}

/** Clear the held Qur'an text, so a run that failed on it can try afresh. */
export async function forgetMushafText(): Promise<void> {
  held.__mushafText = undefined;
}
