"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import type { AyahSection } from "@/lib/class-notes/mushaf-page-189";
import { ayahsFromTopic, groupNotesByAyah, type NoteRow } from "@/lib/class-notes/ayah-notes";
import { TAJ_EDITION } from "@/lib/class-notes/taj-edition";

const BUCKET = "mushaf";

/** The teacher's own photographed pages, as against an imported printing. */
const OWN_SCAN = "own-scan";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

async function companyId() {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("core").rpc("current_company_id");
  if (error || !data) throw new Error("No active company");
  return data as string;
}

/**
 * Put this page's scan into private storage.
 *
 * It is never committed: this repository is public, and the scan is the
 * person's own copy of the muṣḥaf. It goes to the `mushaf` bucket under the
 * company's folder, which is what the storage policy checks, and is read back
 * only through a signed URL.
 *
 * Replacing a page keeps its ayah geometry: the fractions describe where an
 * ayah sits on a page of this muṣḥaf, and a re-scan of the same page is the
 * same page. A scan cropped differently needs them set again, which is why
 * they are a column and not code.
 */
export async function uploadMushafPage(pageNumber: number, formData: FormData) {
  await requirePermission("class_notes", "edit");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "کوئی فائل منتخب نہیں ہوئی" };
  if (file.size > MAX_BYTES) return { error: "فائل ۱۰ ایم بی سے بڑی ہے" };
  if (!ALLOWED.has(file.type)) return { error: "صرف JPEG، PNG یا WebP" };

  const width = Number(formData.get("width"));
  const height = Number(formData.get("height"));
  if (!(width > 0) || !(height > 0)) return { error: "تصویر کی پیمائش نہیں ملی" };

  const supabase = await createClient();
  const company = await companyId();
  const path = `${company}/pages/${pageNumber}-${crypto.randomUUID()}`;

  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, await file.arrayBuffer(), { contentType: file.type });
  if (upErr) return { error: upErr.message };

  // The old scan is replaced, so its bytes have no reader left.
  const { data: existing } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .select("image_path")
    .eq("company_id", company)
    .eq("edition", OWN_SCAN)
    .eq("page_number", pageNumber)
    .maybeSingle();

  const { error: rowErr } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .upsert(
      {
        company_id: company,
        edition: OWN_SCAN,
        page_number: pageNumber,
        image_path: path,
        image_width: width,
        image_height: height,
      },
      { onConflict: "company_id,edition,page_number" },
    );
  if (rowErr) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { error: rowErr.message };
  }

  if (existing?.image_path) await supabase.storage.from(BUCKET).remove([existing.image_path as string]);

  revalidatePath(`/class-notes/mushaf/${pageNumber}`);
  return { success: true as const };
}

/** The page's scan and where each ayah sits on it, for one page. */
export async function loadMushafPage(pageNumber: number) {
  await requirePermission("class_notes", "view");
  const supabase = await createClient();
  const company = await companyId();

  const { data } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .select("image_path, image_width, image_height, ayah_boxes, crop_top, crop_bottom")
    .eq("company_id", company)
    .eq("edition", OWN_SCAN)
    .eq("page_number", pageNumber)
    .maybeSingle();
  if (!data) return null;

  // Signed rather than public: the bucket is private, and the link is good for
  // an hour, which outlasts a sitting with the page open.
  const { data: signed } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(data.image_path as string, 60 * 60);

  return {
    url: signed?.signedUrl ?? null,
    width: Number(data.image_width),
    height: Number(data.image_height),
    boxes: (data.ayah_boxes ?? {}) as Record<string, { x0: number; y0: number; x1: number; y1: number }[]>,
    cropTop: Number(data.crop_top ?? 0),
    cropBottom: Number(data.crop_bottom ?? 0),
  };
}

/**
 * A page of an imported printing: the scan, where every ayah sits on it, and
 * the words of each ayah so the panel has something to show.
 *
 * Only this page's ayahs are read — not the surah's, and not the muṣḥaf's.
 * Opening a page should cost a page.
 */
export async function loadTajPage(pageNumber: number) {
  await requirePermission("class_notes", "view");
  const supabase = await createClient();
  const company = await companyId();

  const { data } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .select(
      "image_path, image_width, image_height, ayah_boxes, ayah_keys, crop_top, crop_bottom, surah_label, juz_label",
    )
    .eq("company_id", company)
    .eq("edition", TAJ_EDITION)
    .eq("page_number", pageNumber)
    .maybeSingle();
  if (!data) return null;

  const keys = (data.ayah_keys ?? []) as string[];
  const pairs = keys.map((k) => k.split(":").map(Number));
  const surahs = [...new Set(pairs.map(([s]) => s))];

  const { data: verses } = await supabase
    .schema("core")
    .from("mushaf_ayahs")
    .select("surah, ayah, text_arabic, translation_ur")
    .in("surah", surahs.length > 0 ? surahs : [0]);

  const text = new Map(
    (verses ?? []).map((v) => [
      `${v.surah}:${v.ayah}`,
      { arabic: v.text_arabic as string | null, translation: v.translation_ur as string | null },
    ]),
  );

  // What the class has written about the ayahs ON THIS PAGE, asked for by
  // ayah and not by page. RLS already keeps this to the company's own classes,
  // through the topic and the class above it.
  //
  // Two ways a note names its ayah: the key saved on it, and — for a topic
  // titled with its range and numbered by ayah — its own number.
  const [{ data: written }, { data: ranged }] = await Promise.all([
    supabase
      .schema("core")
      .from("class_note_items")
      .select("ayah_key, kind, body, needs_verification, position, topic:class_topics(title)")
      .in("ayah_key", keys.length > 0 ? keys : ["-"])
      .order("position"),
    supabase
      .schema("core")
      .from("class_topics")
      .select(
        "title, class:class_sessions!inner(surah), items:class_note_items(ayah_key, kind, body, needs_verification, position)",
      )
      .in("class.surah", surahs.length > 0 ? surahs : [0])
      .ilike("title", "%آیات%"),
  ]);
  const numbered = (
    (ranged ?? []) as unknown as {
      title: string;
      class: { surah: number | null };
      items: (NoteRow & { position: number })[];
    }[]
  ).flatMap((t) => {
    const items = [...t.items].sort((a, b) => a.position - b.position).map((i) => ({ ...i, topic: { title: t.title } }));
    // Those with a saved key are in `written` already.
    return ayahsFromTopic(t.class.surah, t.title, items).filter((_, i) => !items[i].ayah_key);
  });

  const notes = groupNotesByAyah([...((written ?? []) as unknown as NoteRow[]), ...numbered], keys);

  const sections: AyahSection[] = pairs.map(([surah, ayah]) => {
    const key = `${surah}:${ayah}`;
    const t = text.get(key);
    return {
      key,
      surahNumber: surah,
      ayah,
      arabic: t?.arabic ?? undefined,
      translation: t?.translation ?? undefined,
      notes: notes.get(key) ?? [],
    };
  });

  const { data: signed } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(data.image_path as string, 60 * 60);

  return {
    url: signed?.signedUrl ?? null,
    width: Number(data.image_width),
    height: Number(data.image_height),
    boxes: (data.ayah_boxes ?? {}) as Record<string, { x0: number; y0: number; x1: number; y1: number }[]>,
    cropTop: Number(data.crop_top ?? 0),
    cropBottom: Number(data.crop_bottom ?? 0),
    sections,
    surahLabel: (data.surah_label as string | null) ?? "",
    juzLabel: (data.juz_label as string | null) ?? "",
  };
}

/** Which pages of the imported printing are already in. */
export async function importedTajPages(): Promise<{ page: number; fromPdf: boolean }[]> {
  await requirePermission("class_notes", "view");
  const supabase = await createClient();
  const company = await companyId();
  const { data } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .select("page_number, source")
    .eq("company_id", company)
    .eq("edition", TAJ_EDITION)
    .order("page_number");
  // The first pages here came from a phone capture of this printing, before
  // the PDF could be rendered. They still work; they are just the worse
  // picture, and they are marked so they can be replaced rather than hunted.
  return (data ?? []).map((r) => ({
    page: Number(r.page_number),
    fromPdf: String(r.source ?? "").startsWith("Taj Company 16-line PDF"),
  }));
}

/**
 * The pages of the imported printing that carry a sūra, in order.
 *
 * Asked of the pages themselves rather than of a table of where each sūra
 * begins: a page that was never imported has no business in the list, and the
 * last page of a sūra is usually shared with the next one, which the page's
 * own list of ayahs settles and a lookup table would not.
 */
export async function surahTajPages(surah: number): Promise<number[]> {
  await requirePermission("class_notes", "view");
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("core")
    .rpc("mushaf_pages_for_surah", { p_edition: TAJ_EDITION, p_surah: surah });
  if (error) return [];
  return ((data ?? []) as { page_number: number }[]).map((r) => Number(r.page_number));
}
