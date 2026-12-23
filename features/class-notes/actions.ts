"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";
import {
  classHeaderSchema,
  newClassSchema,
  topicNotesSchema,
  type ClassHeaderInput,
  type NewClassInput,
  type NoteItemInput,
} from "./schemas";

type Result<T = undefined> = { error: string } | ({ error?: undefined } & (T extends undefined ? object : { data: T }));

const BASE = "/class-notes";
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

async function ctx(action: "view" | "create" | "edit" | "delete") {
  const [user, companyId, supabase, allowed] = await Promise.all([
    requireUser(),
    getCurrentCompanyId(),
    createClient(),
    hasPermission("class_notes", action),
  ]);
  if (!allowed) throw new Error(`You do not have the right to ${action} class notes.`);
  return { userId: user.id, companyId, db: supabase.schema("core") };
}

/** The course of this name (case and spacing do not count), made if new. */
async function courseId(db: Awaited<ReturnType<typeof ctx>>["db"], companyId: string, name: string) {
  const { data: all, error } = await db.from("class_courses").select("id, name").eq("company_id", companyId);
  if (error) throw new Error(error.message);
  const found = (all ?? []).find((c) => norm(c.name) === norm(name));
  if (found) return found.id as string;
  const { data, error: e2 } = await db
    .from("class_courses")
    .insert({ company_id: companyId, name: name.trim().replace(/\s+/g, " ") })
    .select("id")
    .single();
  if (e2 || !data) throw new Error(e2?.message ?? "Could not add the course");
  return data.id as string;
}

const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : "Something went wrong" });

export async function createClass(input: NewClassInput): Promise<Result<{ id: string }>> {
  try {
    const parsed = newClassSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    const { companyId, userId, db } = await ctx("create");
    const course = await courseId(db, companyId, parsed.data.course);
    const { data, error } = await db
      .from("class_sessions")
      .insert({
        company_id: companyId,
        course_id: course,
        title: parsed.data.title,
        class_date: parsed.data.class_date,
        updated_by: userId,
      })
      .select("id")
      .single();
    if (error || !data) return { error: error?.message ?? "Could not add the class" };
    const seen = new Set<string>();
    const topics = parsed.data.topics.filter((t) => !seen.has(norm(t)) && seen.add(norm(t)));
    if (topics.length) {
      const { error: te } = await db
        .from("class_topics")
        .insert(topics.map((title, position) => ({ class_id: data.id, title, position })));
      if (te) return { error: te.message };
    }
    revalidatePath(BASE);
    return { data: { id: data.id as string } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateClassHeader(id: string, input: ClassHeaderInput): Promise<Result> {
  try {
    const parsed = classHeaderSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
    const { companyId, userId, db } = await ctx("edit");
    const course = await courseId(db, companyId, parsed.data.course);
    const { data, error } = await db
      .from("class_sessions")
      .update({
        course_id: course,
        title: parsed.data.title,
        class_date: parsed.data.class_date,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The class was not saved (not found, or no right to edit)." };
    revalidatePath(BASE);
    revalidatePath(`${BASE}/${id}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

/**
 * Which sūra this class reads, so its own pages of the muṣḥaf open from its
 * tab. Null unlinks it; the pages themselves are untouched either way.
 */
export async function setClassSurah(id: string, surah: number | null): Promise<Result> {
  try {
    if (surah !== null && (!Number.isInteger(surah) || surah < 1 || surah > 114))
      return { error: "Pick a sūra between 1 and 114." };
    const { userId, db } = await ctx("edit");
    const { data, error } = await db
      .from("class_sessions")
      .update({ surah, updated_by: userId, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The class was not changed (not found, or no right to edit)." };
    revalidatePath(BASE);
    revalidatePath(`${BASE}/${id}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

export async function setClassStatus(id: string, status: "draft" | "final"): Promise<Result> {
  try {
    const { userId, db } = await ctx("edit");
    const now = new Date().toISOString();
    const { data, error } = await db
      .from("class_sessions")
      .update({
        status,
        finalized_at: status === "final" ? now : null,
        finalized_by: status === "final" ? userId : null,
        updated_by: userId,
        updated_at: now,
      })
      .eq("id", id)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The class was not changed (not found, or no right to edit)." };
    revalidatePath(BASE);
    revalidatePath(`${BASE}/${id}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

export async function deleteClass(id: string): Promise<Result> {
  try {
    const { db } = await ctx("delete");
    const { data, error } = await db.from("class_sessions").delete().eq("id", id).select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The class was not deleted (not found, or no right to delete)." };
    revalidatePath(BASE);
    return {};
  } catch (e) {
    return fail(e);
  }
}

async function touch(db: Awaited<ReturnType<typeof ctx>>["db"], classId: string, userId: string) {
  await db
    .from("class_sessions")
    .update({ updated_at: new Date().toISOString(), updated_by: userId })
    .eq("id", classId);
}

export async function addTopic(classId: string, title: string): Promise<Result<{ id: string }>> {
  try {
    const t = title.trim().replace(/\s+/g, " ");
    if (!t || t.length > 300) return { error: "Enter the topic (up to 300 characters)." };
    const { userId, db } = await ctx("edit");
    const { data: existing } = await db.from("class_topics").select("id, title, position").eq("class_id", classId);
    if ((existing ?? []).some((x) => norm(x.title) === norm(t))) return { error: "This class already has that topic." };
    const position = Math.max(-1, ...(existing ?? []).map((x) => x.position as number)) + 1;
    const { data, error } = await db
      .from("class_topics")
      .insert({ class_id: classId, title: t, position })
      .select("id")
      .single();
    if (error || !data) return { error: error?.message ?? "Could not add the topic" };
    await touch(db, classId, userId);
    revalidatePath(`${BASE}/${classId}`);
    return { data: { id: data.id as string } };
  } catch (e) {
    return fail(e);
  }
}

export async function renameTopic(classId: string, topicId: string, title: string): Promise<Result> {
  try {
    const t = title.trim().replace(/\s+/g, " ");
    if (!t || t.length > 300) return { error: "Enter the topic (up to 300 characters)." };
    const { userId, db } = await ctx("edit");
    const { data, error } = await db.from("class_topics").update({ title: t }).eq("id", topicId).select("id");
    if (error) return { error: error.code === "23505" ? "This class already has that topic." : error.message };
    if (!data?.length) return { error: "The topic was not saved." };
    await touch(db, classId, userId);
    revalidatePath(`${BASE}/${classId}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTopic(classId: string, topicId: string): Promise<Result> {
  try {
    const { userId, db } = await ctx("edit");
    const { data, error } = await db.from("class_topics").delete().eq("id", topicId).select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The topic was not deleted." };
    await touch(db, classId, userId);
    revalidatePath(`${BASE}/${classId}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

/**
 * Save one topic's notes as the person left them in the editor. A note the
 * person changed, or added, becomes theirs ("manual"): the assistant's next
 * save of the topic replaces only its own notes, never these.
 */
export async function saveTopicNotes(classId: string, topicId: string, items: NoteItemInput[]): Promise<Result> {
  try {
    const parsed = topicNotesSchema.safeParse(items);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid notes" };
    const { userId, db } = await ctx("edit");
    const { data: current, error } = await db
      .from("class_note_items")
      .select("id, kind, body, needs_verification, verification_note, position, source, ayah_key")
      .eq("topic_id", topicId);
    if (error) return { error: error.message };
    const byId = new Map((current ?? []).map((c) => [c.id as string, c]));
    const keep = new Set(parsed.data.map((i) => i.id).filter(Boolean) as string[]);
    const gone = [...byId.keys()].filter((id) => !keep.has(id));
    if (gone.length) {
      const { error: de } = await db.from("class_note_items").delete().in("id", gone);
      if (de) return { error: de.message };
    }
    const now = new Date().toISOString();
    for (const [position, it] of parsed.data.entries()) {
      const note = it.verification_note?.trim() || null;
      const ayah = it.ayah_key ?? null;
      const old = it.id ? byId.get(it.id) : undefined;
      if (old) {
        const changed =
          old.kind !== it.kind ||
          old.body !== it.body ||
          old.needs_verification !== it.needs_verification ||
          (old.verification_note ?? null) !== note ||
          ((old as { ayah_key?: string | null }).ayah_key ?? null) !== ayah;
        if (!changed && old.position === position) continue;
        const { error: ue } = await db
          .from("class_note_items")
          .update({
            kind: it.kind,
            body: it.body,
            needs_verification: it.needs_verification,
            verification_note: note,
            ayah_key: ayah,
            position,
            ...(changed ? { source: "manual", updated_at: now } : {}),
          })
          .eq("id", old.id);
        if (ue) return { error: ue.message };
      } else {
        const { error: ie } = await db.from("class_note_items").insert({
          topic_id: topicId,
          kind: it.kind,
          body: it.body,
          needs_verification: it.needs_verification,
          verification_note: note,
          ayah_key: ayah,
          position,
          source: "manual",
        });
        if (ie) return { error: ie.message };
      }
    }
    await touch(db, classId, userId);
    revalidatePath(`${BASE}/${classId}`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

export async function revokeAssistantToken(id: string): Promise<Result> {
  try {
    const { db } = await ctx("view");
    const { data, error } = await db
      .from("class_ai_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .is("revoked_at", null)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "The connection was not stopped (already stopped, or not yours)." };
    revalidatePath(`${BASE}/connection`);
    return {};
  } catch (e) {
    return fail(e);
  }
}

/** The link to the person's own Sara chat, opened by "Sara se baat karein". */
export async function saveSaraLink(url: string): Promise<Result> {
  try {
    const { userId, db } = await ctx("view");
    const v = url.trim();
    if (v && !/^https:\/\/(chatgpt\.com|chat\.openai\.com)\/\S+$/.test(v))
      return { error: "Paste the link of Sara's chat in ChatGPT (it starts with https://chatgpt.com/)." };
    const { error } = await db
      .from("class_notes_prefs")
      .upsert({ user_id: userId, sara_chat_url: v || null, updated_at: new Date().toISOString() })
      .select("user_id");
    if (error) return { error: error.message };
    revalidatePath(BASE);
    revalidatePath(`${BASE}/connection`);
    return {};
  } catch (e) {
    return fail(e);
  }
}
