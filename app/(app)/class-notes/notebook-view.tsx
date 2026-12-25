import Link from "next/link";
import { BookOpenIcon, PlugIcon, SearchIcon, XIcon } from "lucide-react";

import { formatDate } from "@/lib/format";
import { isTafsir } from "@/lib/class-notes/tafsir";
import { isSurahSummary } from "@/lib/class-notes/tafsir-source";
import { cn } from "@/lib/utils";
import { AddTopicForm, ClassEditor, type ClassData } from "./[id]/class-editor";
import { NewClassDialog } from "./new-class-dialog";
import { NotebookPanes } from "./notebook-panes";
import { CoursePicker } from "./course-picker";

const dmy = (iso: string) => formatDate(iso).replaceAll("-", "/");
const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);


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
  mushafPages,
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
  /** The imported muṣḥaf pages of the sūra this class reads, in order. */
  mushafPages: number[];
}) {
  const course = courses.find((c) => c.id === courseId);
  const tabIndex = Math.max(0, pages.findIndex((p) => p.id === selectedId));
  const colour = TAB_COLOURS[tabIndex % TAB_COLOURS.length];
  const topics = selected?.topics ?? [];
  // The sūra's summary is not one of its pages and does not belong in the run
  // of numbered ones: it is where you start, so it is listed on its own above
  // them. A class without one simply has no such group.
  const summaryTopics = topics.filter((t) => isSurahSummary(t.title));
  const lessonTopics = topics.filter((t) => !isSurahSummary(t.title));
  const pageId = topics.some((t) => t.id === topicId) ? topicId : topics[0]?.id;

  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => v && u.set(k, v));
    const s = u.toString();
    return s ? `/class-notes?${s}` : "/class-notes";
  };

  return (
    <div className="-mt-2 space-y-0">
      {/* Notebook (course) and its class tabs. On a phone the shortcuts stay
          on the first row and the tabs take a row of their own: three of them
          and two buttons do not fit across 390px, and the tabs are what the
          row is for. */}
      <div className="flex flex-wrap items-end gap-2">
        <CoursePicker
          courses={courses}
          courseId={courseId}
          label={course?.name ?? "No course"}
        />
        <nav
          className="order-last flex w-full min-w-0 items-end gap-1 overflow-x-auto pt-1 md:order-none md:w-auto md:flex-1"
          aria-label="Classes"
        >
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
        {/* The muṣḥaf belongs beside the notes of the course that is taught
            off it, and nowhere else: on a fiqh or a language notebook it is
            clutter asking to be pressed by mistake. */}
        {isTafsir(course?.name) && (
          <Link
            // A class that says which sūra it reads opens at ITS first page;
            // the whole muṣḥaf is still a press away, from there.
            href={
              mushafPages.length
                ? `/class-notes/mushaf/taj/${mushafPages[0]}${selectedId ? `?class=${selectedId}` : ""}`
                : "/class-notes/mushaf/taj"
            }
            className="mb-1 ms-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-card px-3 text-xs hover:bg-accent md:ms-0"
          >
            <BookOpenIcon className="size-3.5" /> <span className="font-nastaliq">مصحف</span>
          </Link>
        )}
        <Link
          href="/class-notes/connection"
          className="mb-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-card px-3 text-xs hover:bg-accent"
        >
          <PlugIcon className="size-3.5" /> Sara connection
        </Link>
      </div>


      <NotebookPanes
        borderColour={colour}
        /* Pages (topics of the chosen class) — right, and foldable away */
        topics={
          <>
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
          {/* The pages of the muṣḥaf this class is read off, down the Pages
              sidebar where its topics are — the two things you turn to while
              reading, in one place and in reading order. The top of the page
              stays what it was: the sūra tabs, and the muṣḥaf shortcut.

              Only while not searching: a search is asking about notes, and
              the pages are not an answer to it. A class with no pages linked
              gets neither this list nor the headings, so its sidebar is
              exactly what it was before. */}
          {/* The sūra's own summary, kept apart and placed before the run of
              numbered pages: it is where the reading starts, not one of the
              pages. It carries no heading of its own — the topic is called
              what it is, and a heading above it would only say it twice. */}
          {summaryTopics.length > 0 && !hits && (
            <div className="border-b pb-1" dir="rtl">
              <ul className="pb-1">
                {summaryTopics.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={href({ course: courseId, class: selectedId, topic: t.id })}
                      aria-current={t.id === pageId ? "page" : undefined}
                      className={cn(
                        "font-nastaliq mx-2 flex items-center gap-2 rounded-md px-3 py-1.5 text-sm",
                        t.id === pageId ? "bg-background font-semibold shadow-xs" : "hover:bg-background/60",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {mushafPages.length > 0 && !hits && (
            <div dir="rtl">
              <h2 className="font-nastaliq px-5 pb-1 text-xs font-semibold tracking-wide text-muted-foreground">
                مصحف کے صفحات
              </h2>
              {/* Beside the notes the list keeps to a third of the screen and
                  scrolls; stacked above them on a phone it is shown whole,
                  because a small box that scrolls inside a page that scrolls
                  is a trap. */}
              <ul className="overflow-y-auto pb-2 md:max-h-[32vh]">
                {mushafPages.map((n) => (
                  <li key={n}>
                    <Link
                      // The page remembers the class it was opened from, so
                      // Back returns to that class's tab rather than to the
                      // import screen, which is nobody's way in.
                      href={`/class-notes/mushaf/taj/${n}${selectedId ? `?class=${selectedId}` : ""}`}
                      className="font-nastaliq mx-2 flex items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-background/60"
                    >
                      <BookOpenIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">صفحہ {arabicDigits(n)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <h2 className="font-nastaliq border-t px-5 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground">
                درسی نوٹس
              </h2>
            </div>
          )}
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
              : lessonTopics.map((t) => {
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
          </>
        }
        /* The chosen topic of the chosen class — middle */
        notes={
          selected ? (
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
          )
        }
      />
      <p className="pt-2 text-xs text-muted-foreground">Only written notes are kept here; no audio or recording is stored.</p>
    </div>
  );
}
