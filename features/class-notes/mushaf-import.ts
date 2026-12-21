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
  PAGES_PER_RUN,
  URDU_EDITION,
  URDU_TRANSLATOR,
  arabicUrl,
  pageBoxesUrl,
  pageImageUrl,
  paraOf,
  toReaderBoxes,
  urduUrl,
  type DatasetPage,
} from "@/lib/class-notes/taj-edition";
import { webpSize } from "@/lib/class-notes/webp-size";

const BUCKET = "mushaf";

type Verse = { chapter: number; verse: number; text: string };

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} — ${url}`);
  return (await res.json()) as T;
}

/** The whole Arabic text and the whole Urdu translation, keyed "6:70". */
async function loadText() {
  const [ar, ur] = await Promise.all([
    fetchJson<Verse[] | { quran: Verse[] }>(arabicUrl()),
    fetchJson<Verse[] | { quran: Verse[] }>(urduUrl()),
  ]);
  const rows = (v: Verse[] | { quran: Verse[] }) => (Array.isArray(v) ? v : v.quran);
  const index = (v: Verse[]) => new Map(v.map((r) => [`${r.chapter}:${r.verse}`, r.text]));
  return { arabic: index(rows(ar)), urdu: index(rows(ur)) };
}

async function companyId() {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("core").rpc("current_company_id");
  if (error || !data) throw new Error("No active company");
  return data as string;
}

/**
 * Bring a run of pages of the Taj printing in.
 *
 * Each page is fetched with its checked ayah geometry, copied into the
 * company's own private storage, and recorded against the page number the
 * printed book uses. The words of each ayah on it — the Arabic and the Urdu —
 * are written once into the shared ayah table, so the panel beside the page
 * has something to show the moment an ayah is tapped.
 *
 * A page that is already in is overwritten, which is how a bad import is
 * undone: import it again. The teacher's own scan is untouched, because it
 * lives under a different edition.
 */
type ImportResult = { error?: string; done: number[]; failed: { page: number; why: string }[] };

export async function importTajPages(from: number, to: number): Promise<ImportResult> {
  await requirePermission("class_notes", "edit");

  const first = Math.max(TAJ_FIRST_PAGE, Math.floor(from));
  const last = Math.min(TAJ_LAST_PAGE, Math.floor(to));
  if (!(first <= last)) return { error: "صفحہ نمبر درست نہیں", done: [], failed: [] };
  if (last - first + 1 > PAGES_PER_RUN) {
    return { error: `ایک بار میں زیادہ سے زیادہ ${PAGES_PER_RUN} صفحے`, done: [], failed: [] };
  }

  const supabase = await createClient();
  const company = await companyId();

  let text: { arabic: Map<string, string>; urdu: Map<string, string> };
  try {
    text = await loadText();
  } catch (e) {
    return { error: `ترجمہ نہیں ملا: ${(e as Error).message}`, done: [], failed: [] };
  }

  const done: number[] = [];
  const failed: { page: number; why: string }[] = [];

  for (let page = first; page <= last; page++) {
    try {
      const [meta, imageRes] = await Promise.all([
        fetchJson<DatasetPage>(pageBoxesUrl(page)),
        fetch(pageImageUrl(page), { cache: "no-store" }),
      ]);
      if (!imageRes.ok) throw new Error(`عکس ${imageRes.status}`);

      const bytes = new Uint8Array(await imageRes.arrayBuffer());
      const size = webpSize(bytes);
      if (!size) throw new Error("عکس پڑھا نہیں گیا");

      const { boxes, order } = toReaderBoxes(meta);
      if (order.length === 0) throw new Error("اس صفحے کی آیات درج نہیں");

      // One path per page of an edition, so re-importing replaces the bytes
      // instead of leaving the old ones behind with nobody to read them.
      const path = `${company}/${TAJ_EDITION}/${page}.webp`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, bytes, { contentType: "image/webp", upsert: true });
      if (upErr) throw new Error(upErr.message);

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
            image_width: size.width,
            image_height: size.height,
            ayah_boxes: boxes,
            ayah_keys: order,
            surah_label: surahs.map(surahName).join(" · "),
            juz_label: juzLabel(paraOf(page)),
            source: "legeRise/quran-indopak-ayah-coordinates (MIT)",
            crop_top: 0,
            crop_bottom: 0,
          },
          { onConflict: "company_id,edition,page_number" },
        );
      if (rowErr) throw new Error(rowErr.message);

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
      if (ayahErr) throw new Error(ayahErr.message);

      revalidatePath(`/class-notes/mushaf/${page}`);
      done.push(page);
    } catch (e) {
      failed.push({ page, why: (e as Error).message });
    }
  }

  revalidatePath("/class-notes/mushaf");
  return { done, failed };
}
