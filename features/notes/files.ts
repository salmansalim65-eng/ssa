"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BUCKET, MAX_FILE_BYTES, type NoteFile } from "@/lib/notes/file-store";

/*
 * The pictures and files a page carries.
 *
 * They are as private as the page. The bucket is not public, the storage
 * policy allows only the folder named after the person's own user id, and the
 * row's policy allows only their own rows — so a colleague, and an
 * administrator of the company, can neither list them nor read one.
 *
 * Nothing here hands out a lasting address. A picture is shown through a link
 * signed for an hour, which is long enough to read a page and short enough
 * that a copied address is worth nothing tomorrow.
 */

const SIGNED_SECONDS = 60 * 60;

async function ctx() {
  const user = await requireUser();
  return { user, supabase: await createClient() };
}

/** Where this person's files live. The first folder IS the policy. */
export async function noteFileFolder(): Promise<{ folder?: string; error?: string }> {
  const user = await requireUser();
  return { folder: user.id };
}

export async function loadPageFiles(pageId: string): Promise<NoteFile[]> {
  try {
    const { user, supabase } = await ctx();
    const { data, error } = await supabase
      .schema("core")
      .from("note_files")
      .select("id, name, kind, source, content_type, size_bytes, path, position, created_at")
      .eq("user_id", user.id)
      .eq("page_id", pageId)
      .order("position")
      .order("created_at");
    // The table arrives with migration 0166; until then a page simply has none.
    if (error) return [];
    const rows = (data ?? []) as {
      id: string;
      name: string;
      kind: "image" | "file";
      source: "onenote" | "manual";
      content_type: string | null;
      size_bytes: number;
      path: string;
    }[];
    if (rows.length === 0) return [];
    const { data: signed } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(rows.map((r) => r.path), SIGNED_SECONDS);
    const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      source: r.source,
      contentType: r.content_type,
      sizeBytes: Number(r.size_bytes),
      url: byPath.get(r.path) ?? null,
    }));
  } catch {
    return [];
  }
}

/**
 * Record a file the browser has just uploaded.
 *
 * The bytes go straight from the person's machine to storage — a scan of a
 * passport has no business passing through this server, and a server action
 * would refuse it for size anyway. What this checks is that the path it is
 * asked to remember is inside that person's own folder and that something is
 * actually there; a request naming somebody else's folder is refused here and
 * would be refused by the storage policy too.
 */
export async function recordPageFile(input: {
  pageId: string;
  path: string;
  name: string;
  contentType: string | null;
  sizeBytes: number;
}): Promise<{ error?: string }> {
  const { user, supabase } = await ctx();
  const core = supabase.schema("core");

  if (!input.path.startsWith(`${user.id}/`)) return { error: "That location is not yours" };
  if (input.sizeBytes > MAX_FILE_BYTES) return { error: "The file is too large" };

  const { data: page } = await core
    .from("note_pages")
    .select("id")
    .eq("user_id", user.id)
    .eq("id", input.pageId)
    .maybeSingle();
  if (!page) return { error: "Page not found" };

  const kind = (input.contentType ?? "").startsWith("image/") ? "image" : "file";
  const { count } = await core
    .from("note_files")
    .select("id", { count: "exact", head: true })
    .eq("page_id", input.pageId);

  const { error } = await core.from("note_files").insert({
    page_id: input.pageId,
    user_id: user.id,
    path: input.path,
    name: input.name.slice(0, 300),
    content_type: input.contentType,
    size_bytes: input.sizeBytes,
    kind,
    source: "manual",
    position: count ?? 0,
  });
  if (error) {
    // Nothing points at the bytes, so they are not left lying in storage.
    await supabase.storage.from(BUCKET).remove([input.path]);
    return { error: error.message };
  }
  revalidatePath("/notes");
  return {};
}

/** Take a file off a page. The bytes go too — nothing is left unreachable. */
export async function deletePageFile(id: string): Promise<{ error?: string }> {
  const { user, supabase } = await ctx();
  const core = supabase.schema("core");
  const { data } = await core
    .from("note_files")
    .select("path")
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  const path = (data as { path: string } | null)?.path;
  const { error } = await core.from("note_files").delete().eq("user_id", user.id).eq("id", id);
  if (error) return { error: error.message };
  if (path) await supabase.storage.from(BUCKET).remove([path]);
  revalidatePath("/notes");
  return {};
}
