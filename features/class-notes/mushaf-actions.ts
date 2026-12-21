"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "mushaf";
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
    .eq("page_number", pageNumber)
    .maybeSingle();

  const { error: rowErr } = await supabase
    .schema("core")
    .from("class_mushaf_pages")
    .upsert(
      { company_id: company, page_number: pageNumber, image_path: path, image_width: width, image_height: height },
      { onConflict: "company_id,page_number" },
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
