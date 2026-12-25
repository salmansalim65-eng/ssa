"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/*
 * A personal notebook: sections across the top, pages down the side.
 *
 * Everything here belongs to the person signed in and to nobody else. The
 * table's policy already says so, and every call sets user_id from the session
 * rather than from the browser — a request that names somebody else's section
 * simply finds nothing.
 */

const TAB_COLOURS = [
  "#0ea5e9", "#f59e0b", "#2563eb", "#14b8a6", "#22c55e",
  "#06b6d4", "#64748b", "#db2777", "#84cc16", "#a855f7",
] as const;

export type Section = { id: string; name: string; colour: string; position: number };
export type PageRow = { id: string; section_id: string; title: string; position: number; updated_at: string };
export type PageBody = PageRow & { body: string };

async function db() {
  const user = await requireUser();
  return { user, core: (await createClient()).schema("core") };
}

/** The tabs, and the pages of every one of them — a notebook's spine, not its contents. */
export async function loadNotebook() {
  const { user, core } = await db();
  const [{ data: sections }, { data: pages }] = await Promise.all([
    core.from("note_sections").select("id, name, colour, position").eq("user_id", user.id).order("position").order("created_at"),
    core
      .from("note_pages")
      .select("id, section_id, title, position, updated_at")
      .eq("user_id", user.id)
      .order("position")
      .order("created_at"),
  ]);
  return { sections: (sections ?? []) as Section[], pages: (pages ?? []) as PageRow[] };
}

/** One page's text. Read on its own, so opening a notebook does not fetch every page in it. */
export async function loadPage(pageId: string) {
  const { user, core } = await db();
  const { data } = await core
    .from("note_pages")
    .select("id, section_id, title, body, position, updated_at")
    .eq("user_id", user.id)
    .eq("id", pageId)
    .maybeSingle();
  return (data as PageBody | null) ?? null;
}

export async function addSection(name: string) {
  const { user, core } = await db();
  const title = name.trim();
  if (!title) return { error: "Please enter a name" };

  const { count } = await core
    .from("note_sections")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  const n = count ?? 0;

  const { data, error } = await core
    .from("note_sections")
    .insert({ user_id: user.id, name: title, colour: TAB_COLOURS[n % TAB_COLOURS.length], position: n })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { id: data.id as string };
}

export async function renameSection(id: string, name: string) {
  const { user, core } = await db();
  const title = name.trim();
  if (!title) return { error: "Please enter a name" };
  const { error } = await core.from("note_sections").update({ name: title }).eq("user_id", user.id).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}

export async function setSectionColour(id: string, colour: string) {
  const { user, core } = await db();
  if (!/^#[0-9a-fA-F]{6}$/.test(colour)) return { error: "That colour is not valid" };
  const { error } = await core.from("note_sections").update({ colour }).eq("user_id", user.id).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}

/** A section goes with its pages — the row's cascade does that, not a second call. */
export async function deleteSection(id: string) {
  const { user, core } = await db();
  const { error } = await core.from("note_sections").delete().eq("user_id", user.id).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}

export async function addPage(sectionId: string, title: string) {
  const { user, core } = await db();
  const name = title.trim() || "New page";

  const { count } = await core
    .from("note_pages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("section_id", sectionId);

  const { data, error } = await core
    .from("note_pages")
    .insert({ user_id: user.id, section_id: sectionId, title: name, position: count ?? 0 })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { id: data.id as string };
}

/**
 * Save a page.
 *
 * The title and the text go together: a page is one thing, and saving half of
 * it leaves a note whose heading no longer describes what is under it.
 */
export async function savePage(id: string, title: string, body: string) {
  const { user, core } = await db();
  const name = title.trim();
  if (!name) return { error: "Please enter a title" };
  if (body.length > 200000) return { error: "This page is too long" };
  const { error } = await core
    .from("note_pages")
    .update({ title: name, body })
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}

export async function deletePage(id: string) {
  const { user, core } = await db();
  const { error } = await core.from("note_pages").delete().eq("user_id", user.id).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}

/** Move a page to another tab — what dragging it across in a notebook does. */
export async function movePage(id: string, sectionId: string) {
  const { user, core } = await db();
  const { count } = await core
    .from("note_pages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("section_id", sectionId);
  const { error } = await core
    .from("note_pages")
    .update({ section_id: sectionId, position: count ?? 0 })
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return { success: true as const };
}
