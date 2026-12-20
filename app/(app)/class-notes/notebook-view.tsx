import Link from "next/link";
import { PlugIcon, SearchIcon, XIcon } from "lucide-react";

import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClassEditor, type ClassData } from "./[id]/class-editor";
import { NewClassDialog } from "./new-class-dialog";

const dmy = (iso: string) => formatDate(iso).replaceAll("-", "/");

// OneNote-like section colours, by the course's place in the list.
export const TAB_COLOURS = ["#2e9e44", "#d6338c", "#e8620c", "#b5179e", "#d9480f", "#7b2cbf", "#8f8a12", "#8c5a3c", "#1f3a93", "#9c27b0"];

export type ListRow = {
  id: string;
  title: string;
  class_date: string;
  status: "draft" | "final";
  course_id: string;
  updated_at: string;
};

/** The notebook: course tabs on top, the course's classes on the right, the chosen class in the middle. */
export function NotebookView({
  courses,
  courseId,
  pages,
  selectedId,
  selected,
  q,
  canCreate,
  canEdit,
  canDelete,
  saraUrl,
}: {
  courses: { id: string; name: string }[];
  courseId: string;
  pages: ListRow[];
  selectedId: string | undefined;
  selected: ClassData | null;
  q: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  saraUrl: string | null;
}) {
  const courseIndex = Math.max(0, courses.findIndex((c) => c.id === courseId));
  const colour = TAB_COLOURS[courseIndex % TAB_COLOURS.length];
  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => v && u.set(k, v));
    const s = u.toString();
    return s ? `/class-notes?${s}` : "/class-notes";
  };

  return (
    <div className="-mt-2 space-y-0">
      {/* Course tabs */}
      <div className="flex items-end gap-2">
        <nav className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto pt-1" aria-label="Courses">
          {courses.map((c, i) => {
            const active = c.id === courseId;
            const bg = TAB_COLOURS[i % TAB_COLOURS.length];
            return (
              <Link
                key={c.id}
                href={href({ course: c.id })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-t-md px-4 text-sm whitespace-nowrap text-white transition-all",
                  active ? "py-2.5 font-semibold shadow-sm" : "py-2 opacity-80 hover:opacity-100",
                )}
                style={{ backgroundColor: bg }}
              >
                {c.name}
              </Link>
            );
          })}
          {!courses.length && <span className="py-2 text-sm text-muted-foreground">No courses yet</span>}
        </nav>
        <div className="flex shrink-0 gap-2 pb-1">
          <Link
            href="/class-notes/connection"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-3 text-xs hover:bg-accent"
          >
            <PlugIcon className="size-3.5" /> Sara connection
          </Link>
        </div>
      </div>

      {/* Notebook */}
      <div
        className="grid min-h-[70vh] overflow-hidden rounded-b-lg rounded-tr-lg border-t-4 bg-card shadow-xs md:grid-cols-[minmax(0,1fr)_260px]"
        style={{ borderTopColor: colour }}
      >
        {/* Pages (classes) — right */}
        <aside className="order-first border-b bg-muted/40 md:order-last md:border-b-0 md:border-l">
          <div className="space-y-2 p-3">
            {canCreate && <NewClassDialog courses={courses.map((c) => c.name)} defaultCourse={courses[courseIndex]?.name} />}
            <form className="relative" action="/class-notes">
              <input type="hidden" name="course" value={courseId} />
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
                  href={href({ course: courseId })}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
                  aria-label="Clear search"
                >
                  <XIcon className="size-3.5" />
                </Link>
              )}
            </form>
          </div>
          <ul className="max-h-[70vh] overflow-y-auto pb-2">
            {pages.map((p) => {
              const active = p.id === selectedId;
              return (
                <li key={p.id}>
                  <Link
                    href={href({ course: courseId, class: p.id, q: q || undefined })}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "mx-2 block rounded-md px-3 py-2 text-sm",
                      active ? "bg-background font-semibold shadow-xs" : "hover:bg-background/60",
                    )}
                  >
                    <span className="block truncate" dir="auto">
                      {p.title}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {dmy(p.class_date)}
                      {p.status === "final" ? " · Final" : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
            {!pages.length && (
              <li className="px-5 py-3 text-sm text-muted-foreground">
                {q ? "No class in this course matches." : courses.length ? "No classes in this course." : "Add your first class."}
              </li>
            )}
          </ul>
        </aside>

        {/* The chosen class — middle */}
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
              courses={courses.map((c) => c.name)}
              canEdit={canEdit}
              canDelete={canDelete}
              saraUrl={saraUrl}
              accent={colour}
            />
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">
              Choose a class on the right{canCreate ? ", or add a new one" : ""}.
            </p>
          )}
        </main>
      </div>
      <p className="pt-2 text-xs text-muted-foreground">Only written notes are kept here; no audio or recording is stored.</p>
    </div>
  );
}
