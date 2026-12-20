import Link from "next/link";
import { ChevronDownIcon, PlugIcon, SearchIcon, XIcon } from "lucide-react";

import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AddTopicForm, ClassEditor, type ClassData } from "./[id]/class-editor";
import { NewClassDialog } from "./new-class-dialog";

const dmy = (iso: string) => formatDate(iso).replaceAll("-", "/");

// OneNote-like section colours, by the class's place among the course's tabs.
export const TAB_COLOURS = ["#2e9e44", "#d6338c", "#e8620c", "#b5179e", "#d9480f", "#7b2cbf", "#8f8a12", "#8c5a3c", "#1f3a93", "#9c27b0"];

export type ListRow = {
  id: string;
  title: string;
  class_date: string;
  status: "draft" | "final";
  course_id: string;
  updated_at: string;
};
export type SearchHit = { classId: string; classTitle: string; topicId: string; topicTitle: string };

/**
 * The notebook: the course (notebook) at the top left, its classes as coloured
 * tabs along the top, the chosen class's topics as pages on the right, and the
 * chosen topic's notes alone in the middle.
 */
export function NotebookView({
  courses,
  courseId,
  pages,
  selectedId,
  selected,
  topicId,
  hits,
  q,
  canCreate,
  canEdit,
  canDelete,
  saraUrl,
}: {
  courses: { id: string; name: string }[];
  courseId: string;
  /** the course's classes (the tabs), newest first */
  pages: ListRow[];
  selectedId: string | undefined;
  selected: ClassData | null;
  topicId: string | undefined;
  hits: SearchHit[] | null;
  q: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  saraUrl: string | null;
}) {
  const course = courses.find((c) => c.id === courseId);
  const tabIndex = Math.max(0, pages.findIndex((p) => p.id === selectedId));
  const colour = TAB_COLOURS[tabIndex % TAB_COLOURS.length];
  const topics = selected?.topics ?? [];
  const pageId = topics.some((t) => t.id === topicId) ? topicId : topics[0]?.id;

  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => v && u.set(k, v));
    const s = u.toString();
    return s ? `/class-notes?${s}` : "/class-notes";
  };

  return (
    <div className="-mt-2 space-y-0">
      {/* Notebook (course) and its class tabs */}
      <div className="flex items-end gap-2">
        <details className="relative shrink-0 self-center">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold tracking-wide uppercase hover:bg-accent">
            {course?.name ?? "No course"} <ChevronDownIcon className="size-4" />
          </summary>
          <div className="absolute left-0 z-20 mt-1 max-h-80 w-64 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
            {courses.map((c) => (
              <Link
                key={c.id}
                href={href({ course: c.id })}
                className={cn(
                  "block rounded px-3 py-1.5 text-sm hover:bg-accent",
                  c.id === courseId && "bg-accent font-semibold",
                )}
              >
                {c.name}
              </Link>
            ))}
            {!courses.length && <p className="px-3 py-1.5 text-sm text-muted-foreground">No courses yet</p>}
          </div>
        </details>
        <nav className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto pt-1" aria-label="Classes">
          {pages.map((p, i) => {
            const active = p.id === selectedId;
            return (
              <Link
                key={p.id}
                href={href({ course: courseId, class: p.id })}
                aria-current={active ? "page" : undefined}
                title={`${p.title} · ${dmy(p.class_date)}`}
                className={cn(
                  "max-w-56 shrink-0 truncate rounded-t-md px-4 text-sm whitespace-nowrap text-white transition-all",
                  active ? "py-2.5 font-semibold shadow-sm" : "py-2 opacity-80 hover:opacity-100",
                )}
                style={{ backgroundColor: TAB_COLOURS[i % TAB_COLOURS.length] }}
                dir="auto"
              >
                {p.title}
              </Link>
            );
          })}
          {!pages.length && <span className="py-2 text-sm text-muted-foreground">No classes yet</span>}
          {canCreate && (
            <NewClassDialog courses={courses.map((c) => c.name)} defaultCourse={course?.name} compact />
          )}
        </nav>
        <Link
          href="/class-notes/connection"
          className="mb-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-card px-3 text-xs hover:bg-accent"
        >
          <PlugIcon className="size-3.5" /> Sara connection
        </Link>
      </div>

      <div
        className="grid min-h-[70vh] overflow-hidden rounded-b-lg rounded-tr-lg border-t-4 bg-card shadow-xs md:grid-cols-[minmax(0,1fr)_260px]"
        style={{ borderTopColor: colour }}
      >
        {/* Pages (topics of the chosen class) — right */}
        <aside className="order-first border-b bg-muted/40 md:order-last md:border-b-0 md:border-l">
          <div className="space-y-2 p-3">
            {selected && canEdit && selected.status === "draft" && (
              <AddTopicForm classId={selected.id} courseId={courseId} />
            )}
            <form className="relative" action="/class-notes">
              <input type="hidden" name="course" value={courseId} />
              {selectedId && <input type="hidden" name="class" value={selectedId} />}
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search this course"
                className="h-8 w-full rounded-md border border-input bg-card pr-7 pl-8 text-sm"
                dir="auto"
              />
              {q && (
                <Link
                  href={href({ course: courseId, class: selectedId, topic: pageId })}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
                  aria-label="Clear search"
                >
                  <XIcon className="size-3.5" />
                </Link>
              )}
            </form>
          </div>
          <ul className="max-h-[70vh] overflow-y-auto pb-2">
            {hits
              ? hits.map((h) => (
                  <li key={h.topicId}>
                    <Link
                      href={href({ course: courseId, class: h.classId, topic: h.topicId, q })}
                      className={cn(
                        "mx-2 block rounded-md px-3 py-2 text-sm",
                        h.topicId === pageId ? "bg-background font-semibold shadow-xs" : "hover:bg-background/60",
                      )}
                    >
                      <span className="block truncate" dir="auto">
                        {h.topicTitle}
                      </span>
                      <span className="block truncate text-xs font-normal text-muted-foreground" dir="auto">
                        {h.classTitle}
                      </span>
                    </Link>
                  </li>
                ))
              : topics.map((t) => {
                  const active = t.id === pageId;
                  const flagged = t.items.some((i) => i.needs_verification);
                  return (
                    <li key={t.id}>
                      <Link
                        href={href({ course: courseId, class: selectedId, topic: t.id })}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "mx-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm",
                          active ? "bg-background font-semibold shadow-xs" : "hover:bg-background/60",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate" dir="auto">
                          {t.title}
                        </span>
                        {flagged && <span className="size-1.5 shrink-0 rounded-full bg-amber-500" title="Needs verifying" />}
                      </Link>
                    </li>
                  );
                })}
            {hits && !hits.length && <li className="px-5 py-3 text-sm text-muted-foreground">Nothing in this course matches.</li>}
            {!hits && selected && !topics.length && (
              <li className="px-5 py-3 text-sm text-muted-foreground">No topics in this class yet.</li>
            )}
          </ul>
        </aside>

        {/* The chosen topic of the chosen class — middle */}
        <main
          className="min-w-0 p-4 sm:p-6"
          style={{
            backgroundImage:
              "linear-gradient(to right, transparent 0, transparent 3px, rgb(239 68 68 / .35) 3px, rgb(239 68 68 / .35) 4px, transparent 4px), repeating-linear-gradient(to bottom, transparent 0, transparent 31px, rgb(59 130 246 / .13) 31px, rgb(59 130 246 / .13) 32px)",
          }}
        >
          {selected ? (
            <ClassEditor
              key={selected.id}
              data={selected}
              topicId={pageId}
              courses={courses.map((c) => c.name)}
              canEdit={canEdit}
              canDelete={canDelete}
              saraUrl={saraUrl}
              accent={colour}
            />
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {courses.length ? "Choose a class tab above" : "Add your first class"}
              {canCreate ? " (+ adds a new class)." : "."}
            </p>
          )}
        </main>
      </div>
      <p className="pt-2 text-xs text-muted-foreground">Only written notes are kept here; no audio or recording is stored.</p>
    </div>
  );
}
