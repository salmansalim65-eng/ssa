import { notFound } from "next/navigation";

import { hasPermission } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ClassData } from "./[id]/class-editor";
import { NotebookView, type ListRow } from "./notebook-view";

export const metadata = { title: "Class Notes" };

/**
 * Class Notes as a notebook (OneNote-like): a coloured tab per course along the
 * top; the chosen course's classes down the right, the chosen one marked; and
 * the chosen class in the middle — title, date and its notes topic by topic.
 */

type Search = { course?: string; class?: string; q?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const like = (s: string) => `%${s.replace(/[%_\\]/g, (c) => "\\" + c)}%`;

export default async function ClassNotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [canView, canCreate, canEdit, canDelete, user] = await Promise.all([
    hasPermission("class_notes", "view"),
    hasPermission("class_notes", "create"),
    hasPermission("class_notes", "edit"),
    hasPermission("class_notes", "delete"),
    requireUser(),
  ]);
  if (!canView) notFound();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const db = (await createClient()).schema("core");

  const [{ data: courseRows }, { data: allClasses }, { data: prefs }] = await Promise.all([
    db.from("class_courses").select("id, name").order("name"),
    db
      .from("class_sessions")
      .select("id, title, class_date, status, course_id, updated_at")
      .order("class_date", { ascending: false })
      .order("title")
      .limit(2000),
    db.from("class_notes_prefs").select("sara_chat_url").eq("user_id", user.id).maybeSingle(),
  ]);
  const courses = (courseRows ?? []) as { id: string; name: string }[];
  const classes = (allClasses ?? []) as ListRow[];

  // The class asked for, else the course asked for, else where the last work was.
  const asked = UUID.test(sp.class ?? "") ? classes.find((c) => c.id === sp.class) : undefined;
  const latest = [...classes].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const courseId =
    asked?.course_id ??
    (courses.some((c) => c.id === sp.course) ? sp.course! : (latest?.course_id ?? courses[0]?.id ?? ""));
  let pages = classes.filter((c) => c.course_id === courseId);

  if (q && pages.length) {
    const ids = pages.map((p) => p.id);
    const [byTopic, byNote] = await Promise.all([
      db.from("class_topics").select("class_id").in("class_id", ids).ilike("title", like(q)),
      db
        .from("class_note_items")
        .select("topic:class_topics!inner(class_id)")
        .in("topic.class_id", ids)
        .ilike("body", like(q))
        .limit(2000),
    ]);
    const hit = new Set([
      ...(byTopic.data ?? []).map((r) => r.class_id as string),
      ...((byNote.data ?? []) as unknown as { topic: { class_id: string } }[]).map((r) => r.topic.class_id),
    ]);
    const ql = q.toLowerCase();
    pages = pages.filter((p) => hit.has(p.id) || p.title.toLowerCase().includes(ql));
  }

  const selectedId = asked && asked.course_id === courseId ? asked.id : pages[0]?.id;

  let selected: ClassData | null = null;
  if (selectedId) {
    const { data } = await db
      .from("class_sessions")
      .select(
        "id, title, class_date, status, updated_at, course:class_courses(name), topics:class_topics(id, title, position, created_at, items:class_note_items(id, kind, body, needs_verification, verification_note, position, source, created_at))",
      )
      .eq("id", selectedId)
      .maybeSingle();
    if (data) {
      const raw = data as unknown as Omit<ClassData, "course"> & { course: { name: string } | null };
      const byOrder = <T extends { position: number; created_at: string }>(a: T, b: T) =>
        a.position - b.position || a.created_at.localeCompare(b.created_at);
      selected = {
        ...raw,
        course: raw.course?.name ?? "",
        topics: [...raw.topics].sort(byOrder).map((t) => ({ ...t, items: [...t.items].sort(byOrder) })),
      };
    }
  }

  return (
    <NotebookView
      courses={courses}
      courseId={courseId}
      pages={pages}
      selectedId={selectedId}
      selected={selected}
      q={q}
      canCreate={canCreate}
      canEdit={canEdit}
      canDelete={canDelete}
      saraUrl={(prefs?.sara_chat_url as string | null) ?? null}
    />
  );
}
