import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { ClassEditor, type ClassData } from "./class-editor";

export const metadata = { title: "Class Notes" };

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [canView, canEdit, canDelete] = await Promise.all([
    hasPermission("class_notes", "view"),
    hasPermission("class_notes", "edit"),
    hasPermission("class_notes", "delete"),
  ]);
  if (!canView) notFound();

  const db = (await createClient()).schema("core");
  const [{ data }, { data: courses }] = await Promise.all([
    db
      .from("class_sessions")
      .select(
        "id, title, class_date, status, updated_at, course:class_courses(name), topics:class_topics(id, title, position, created_at, items:class_note_items(id, kind, body, needs_verification, verification_note, position, source, created_at))",
      )
      .eq("id", id)
      .maybeSingle(),
    db.from("class_courses").select("name").order("name"),
  ]);
  if (!data) notFound();

  const raw = data as unknown as Omit<ClassData, "course"> & { course: { name: string } | null };
  const byOrder = <T extends { position: number; created_at: string }>(a: T, b: T) =>
    a.position - b.position || a.created_at.localeCompare(b.created_at);
  const cls: ClassData = {
    ...raw,
    course: raw.course?.name ?? "",
    topics: [...raw.topics].sort(byOrder).map((t) => ({ ...t, items: [...t.items].sort(byOrder) })),
  };

  return (
    <div className="space-y-5">
      <PageHeader title={cls.title} backHref="/class-notes" backLabel="Class Notes" />
      <ClassEditor
        data={cls}
        courses={(courses ?? []).map((c) => c.name as string)}
        canEdit={canEdit}
        canDelete={canDelete}
      />
    </div>
  );
}
