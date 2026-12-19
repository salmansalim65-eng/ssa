import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangleIcon, PlugIcon, SearchIcon } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { hasPermission } from "@/lib/auth/permissions";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { NewClassDialog } from "./new-class-dialog";

export const metadata = { title: "Class Notes" };

type Search = { course?: string; topic?: string; from?: string; to?: string; q?: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const like = (s: string) => `%${s.replace(/[%_\\]/g, (c) => "\\" + c)}%`;

type Row = {
  id: string;
  title: string;
  class_date: string;
  status: "draft" | "final";
  updated_at: string;
  course: { name: string } | null;
  topics: { title: string; position: number; items: { count: number }[] }[];
};

export default async function ClassNotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [canView, canCreate] = await Promise.all([
    hasPermission("class_notes", "view"),
    hasPermission("class_notes", "create"),
  ]);
  if (!canView) notFound();
  const sp = await searchParams;
  const course = sp.course ?? "";
  const topic = (sp.topic ?? "").trim();
  const q = (sp.q ?? "").trim();
  const from = DATE.test(sp.from ?? "") ? sp.from! : "";
  const to = DATE.test(sp.to ?? "") ? sp.to! : "";

  const db = (await createClient()).schema("core");
  const { data: courses } = await db.from("class_courses").select("id, name").order("name");

  // Topic and text filters narrow to the classes they appear in.
  let only: Set<string> | null = null;
  const narrow = (ids: string[]) => {
    only = only ? new Set(ids.filter((i) => only!.has(i))) : new Set(ids);
  };
  if (topic) {
    const { data } = await db.from("class_topics").select("class_id").ilike("title", like(topic)).limit(2000);
    narrow((data ?? []).map((r) => r.class_id as string));
  }
  if (q) {
    const [byTitle, byTopic, byNote] = await Promise.all([
      db.from("class_sessions").select("id").ilike("title", like(q)).limit(2000),
      db.from("class_topics").select("class_id").ilike("title", like(q)).limit(2000),
      db.from("class_note_items").select("topic:class_topics!inner(class_id)").ilike("body", like(q)).limit(2000),
    ]);
    narrow([
      ...(byTitle.data ?? []).map((r) => r.id as string),
      ...(byTopic.data ?? []).map((r) => r.class_id as string),
      ...((byNote.data ?? []) as unknown as { topic: { class_id: string } }[]).map((r) => r.topic.class_id),
    ]);
  }

  let rows: Row[] = [];
  const onlyIds = only as Set<string> | null;
  if (!onlyIds || onlyIds.size) {
    let query = db
      .from("class_sessions")
      .select(
        "id, title, class_date, status, updated_at, course:class_courses(name), topics:class_topics(title, position, items:class_note_items(count))",
      )
      .order("class_date", { ascending: false })
      .order("title")
      .limit(300);
    if (course) query = query.eq("course_id", course);
    if (from) query = query.gte("class_date", from);
    if (to) query = query.lte("class_date", to);
    if (onlyIds) query = query.in("id", [...onlyIds].slice(0, 300));
    const { data } = await query;
    rows = (data ?? []) as unknown as Row[];
  }
  const filtered = Boolean(course || topic || q || from || to);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Class Notes"
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/class-notes/connection">
                <PlugIcon /> Sara connection
              </Link>
            </Button>
            {canCreate && <NewClassDialog courses={(courses ?? []).map((c) => c.name as string)} />}
          </div>
        }
      />

      <form className="grid gap-2 rounded-lg border bg-card p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_1.4fr_auto]">
        <select
          name="course"
          defaultValue={course}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
          aria-label="Course"
        >
          <option value="">All courses</option>
          {(courses ?? []).map((c) => (
            <option key={c.id as string} value={c.id as string}>
              {c.name as string}
            </option>
          ))}
        </select>
        <Input name="topic" defaultValue={topic} placeholder="Topic" aria-label="Topic" />
        <Input type="date" name="from" defaultValue={from} aria-label="From date" />
        <Input type="date" name="to" defaultValue={to} aria-label="To date" />
        <Input name="q" defaultValue={q} placeholder="Any words in a title, topic or note" aria-label="Search" />
        <div className="flex gap-2">
          <Button type="submit">
            <SearchIcon /> Find
          </Button>
          {filtered && (
            <Button asChild variant="ghost">
              <Link href="/class-notes">Clear</Link>
            </Button>
          )}
        </div>
      </form>

      {!rows.length ? (
        <EmptyState
          title={filtered ? "No class matches" : "No classes yet"}
          description={
            filtered
              ? "Try another course, topic, date or word."
              : "Add a class with its course, title, date and topics. Sara can then write its notes topic by topic."
          }
        />
      ) : (
        <div className="divide-y overflow-hidden rounded-lg border bg-card shadow-xs">
          {rows.map((r) => {
            const topics = [...r.topics].sort((a, b) => a.position - b.position);
            const notes = topics.reduce((n, t) => n + (t.items?.[0]?.count ?? 0), 0);
            return (
              <Link key={r.id} href={`/class-notes/${r.id}`} className="block p-4 transition-colors hover:bg-accent/50">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-xs font-medium tracking-wide text-primary uppercase">{r.course?.name}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(r.class_date).replaceAll("-", "/")}</span>
                  <Badge variant={r.status === "final" ? "success" : "secondary"}>
                    {r.status === "final" ? "Final" : "Draft"}
                  </Badge>
                </div>
                <div className="mt-1 font-medium">{r.title}</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {topics.length ? topics.map((t) => t.title).join(" · ") : "No topics yet"}
                  <span className="ml-2 whitespace-nowrap">
                    ({notes} {notes === 1 ? "note" : "notes"})
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <AlertTriangleIcon className="size-3.5" /> Only written notes are kept here; no audio or recording is stored.
      </p>
    </div>
  );
}
