"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  LockOpenIcon,
  MessageCircleIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  addTopic,
  deleteClass,
  deleteTopic,
  renameTopic,
  saveTopicNotes,
  setClassStatus,
  updateClassHeader,
} from "@/features/class-notes/actions";
import { NOTE_KINDS, type NoteKind } from "@/features/class-notes/schemas";
import { ShareTopicButton } from "../share-topic-button";

export type NoteItem = {
  id: string;
  kind: NoteKind;
  body: string;
  needs_verification: boolean;
  verification_note: string | null;
  position: number;
  source: "assistant" | "manual";
  created_at: string;
};
export type Topic = { id: string; title: string; position: number; created_at: string; items: NoteItem[] };
export type ClassData = {
  id: string;
  title: string;
  class_date: string;
  status: "draft" | "final";
  updated_at: string;
  course: string;
  topics: Topic[];
};

const KIND_LABEL: Record<NoteKind, string> = { point: "Point", example: "Example", reference: "Reference" };
const KIND_STYLE: Record<NoteKind, string> = {
  point: "bg-primary/10 text-primary",
  example: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  reference: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
};
const dmy = (iso: string) => formatDate(iso).replaceAll("-", "/");

type Draft = {
  id?: string;
  kind: NoteKind;
  body: string;
  needs_verification: boolean;
  verification_note: string;
};

export function ClassEditor({
  data,
  courses,
  canEdit,
  canDelete,
  saraUrl,
  accent,
  topicId,
}: {
  data: ClassData;
  courses: string[];
  canEdit: boolean;
  canDelete: boolean;
  /** the person's own Sara chat; null until they save it on Sara connection */
  saraUrl: string | null;
  accent?: string;
  /** the topic (page) to show; the first one when not given */
  topicId?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const editable = canEdit && data.status === "draft";
  const [editHead, setEditHead] = useState(false);
  const [head, setHead] = useState({ course: data.course, title: data.title, class_date: data.class_date });
  const pageIndex = Math.max(0, data.topics.findIndex((t) => t.id === topicId));
  const page = data.topics[pageIndex];
  const flagged = data.topics.reduce((n, t) => n + t.items.filter((i) => i.needs_verification).length, 0);

  const run = (fn: () => Promise<{ error?: string }>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.error !== undefined) return void toast.error(r.error);
      done?.();
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <section className="pb-2">
        {editHead ? (
          <form
            className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => updateClassHeader(data.id, head), () => setEditHead(false));
            }}
          >
            <Input
              list="cn-courses-edit"
              value={head.course}
              onChange={(e) => setHead({ ...head, course: e.target.value })}
              aria-label="Course"
              required
            />
            <datalist id="cn-courses-edit">
              {courses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <Input
              value={head.title}
              onChange={(e) => setHead({ ...head, title: e.target.value })}
              aria-label="Title"
              dir="auto"
              required
            />
            <Input
              type="date"
              value={head.class_date}
              onChange={(e) => setHead({ ...head, class_date: e.target.value })}
              aria-label="Date"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                Save
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditHead(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold" dir="auto">
                  {data.title}
                </span>
                <span className="text-xs font-medium tracking-wide uppercase" style={{ color: accent }}>
                  {data.course}
                </span>
                <Badge variant={data.status === "final" ? "success" : "secondary"}>
                  {data.status === "final" ? "Final" : "Draft"}
                </Badge>
                {flagged > 0 && (
                  <Badge variant="warning">
                    {flagged} to verify
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {saraUrl ? (
                <Button asChild size="sm" variant="outline">
                  <a href={saraUrl} target="_blank" rel="noopener noreferrer">
                    <MessageCircleIcon /> Sara se baat karein
                  </a>
                </Button>
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link href="/class-notes/connection#sara-link">
                    <MessageCircleIcon /> Sara se baat karein
                  </Link>
                </Button>
              )}
              {editable && (
                <Button variant="outline" size="sm" onClick={() => setEditHead(true)}>
                  <PencilIcon /> Edit
                </Button>
              )}
              {canEdit &&
                (data.status === "draft" ? (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      if (
                        flagged === 0 ||
                        confirm(`${flagged} note(s) still need verifying. Finalize anyway?`)
                      )
                        run(() => setClassStatus(data.id, "final"));
                    }}
                  >
                    <CheckCircle2Icon /> Finalize
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => setClassStatus(data.id, "draft"))}>
                    <LockOpenIcon /> Reopen
                  </Button>
                ))}
              {canDelete && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  disabled={pending}
                  onClick={() => {
                    if (confirm("Delete this class and all its notes?"))
                      start(async () => {
                        const r = await deleteClass(data.id);
                        if (r.error !== undefined) return void toast.error(r.error);
                        router.push("/class-notes");
                      });
                  }}
                >
                  <Trash2Icon /> Delete
                </Button>
              )}
            </div>
          </div>
        )}
        {data.status === "final" && (
          <p className="mt-3 text-xs text-muted-foreground">
            Final: Sara can read this class but cannot change it. Reopen it to edit or to let Sara save notes again.
          </p>
        )}
      </section>

      {page ? (
        <TopicCard
          key={page.id}
          classId={data.id}
          topic={page}
          index={pageIndex + 1}
          editable={editable}
          date={data.class_date}
          classTitle={data.title}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No topics yet. Add a topic on the right, or let Sara add them when it saves the notes.
        </p>
      )}
    </div>
  );
}

/** "Add topic" in the topics list (OneNote's Add Page): adds a page to the class and opens it. */
export function AddTopicForm({ classId, courseId }: { classId: string; courseId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addTopic(classId, title);
          if (r.error !== undefined) return void toast.error(r.error);
          setTitle("");
          router.push(`/class-notes?course=${courseId}&class=${classId}&topic=${r.data.id}`);
        });
      }}
    >
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="New topic"
        dir="auto"
        className="h-8 text-sm"
      />
      <Button type="submit" size="sm" variant="outline" disabled={pending || !title.trim()} aria-label="Add topic">
        <PlusIcon />
      </Button>
    </form>
  );
}

function TopicCard({
  classId,
  topic,
  index,
  editable,
  date,
  classTitle,
}: {
  classId: string;
  topic: Topic;
  index: number;
  editable: boolean;
  date: string;
  /** NOT a CSS class — the class (lesson) this topic belongs to, to head a shared message. */
  classTitle: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(topic.title);
  const [items, setItems] = useState<Draft[]>([]);

  const begin = () => {
    setTitle(topic.title);
    setItems(
      topic.items.map((i) => ({
        id: i.id,
        kind: i.kind,
        body: i.body,
        needs_verification: i.needs_verification,
        verification_note: i.verification_note ?? "",
      })),
    );
    setEditing(true);
  };
  const set = (n: number, patch: Partial<Draft>) => setItems(items.map((it, k) => (k === n ? { ...it, ...patch } : it)));
  const move = (n: number, d: -1 | 1) => {
    const next = [...items];
    const [x] = next.splice(n, 1);
    next.splice(n + d, 0, x);
    setItems(next);
  };

  const save = () =>
    start(async () => {
      if (title.trim() !== topic.title) {
        const r = await renameTopic(classId, topic.id, title);
        if (r.error !== undefined) return void toast.error(r.error);
      }
      const r = await saveTopicNotes(
        classId,
        topic.id,
        items
          .filter((i) => i.body.trim())
          .map((i) => ({ ...i, verification_note: i.verification_note.trim() || null })),
      );
      if (r.error !== undefined) return void toast.error(r.error);
      setEditing(false);
      router.refresh();
    });

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        {editing ? (
          <Input value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" aria-label="Topic" className="max-w-lg" />
        ) : (
          <div className="min-w-0">
            <h1 className="border-b pb-1 text-2xl font-medium tracking-wide sm:text-3xl" dir="auto">
              <span className="mr-2 text-muted-foreground">{index}.</span>
              {topic.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{dmy(date)}</p>
          </div>
        )}
        {!editing && (
          <div className="flex gap-1">
            <ShareTopicButton
              topicTitle={topic.title}
              classTitle={classTitle}
              date={dmy(date)}
              bodies={topic.items.map((i) => i.body)}
            />
            {editable && (
            <Button variant="ghost" size="sm" onClick={begin}>
              <PencilIcon /> Edit
            </Button>
            )}
            {editable && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={pending}
              onClick={() => {
                if (confirm(`Delete the topic "${topic.title}" and its notes?`))
                  start(async () => {
                    const r = await deleteTopic(classId, topic.id);
                    if (r.error !== undefined) return void toast.error(r.error);
                    router.replace(`/class-notes?class=${classId}`);
                    router.refresh();
                  });
              }}
              aria-label="Delete topic"
            >
              <Trash2Icon />
            </Button>
            )}
          </div>
        )}
      </header>

      {!editing ? (
        topic.items.length ? (
          <ol className="divide-y rounded-lg border border-border/60 bg-card/85">
            {topic.items.map((it) => (
              <li key={it.id} className={cn("px-4 py-2.5", it.needs_verification && "bg-warning/10")}>
                <div className="flex items-start gap-3">
                  <span className={cn("mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", KIND_STYLE[it.kind])}>
                    {KIND_LABEL[it.kind]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed whitespace-pre-wrap" dir="auto">
                      {it.body}
                    </p>
                    {it.needs_verification && (
                      <p className="mt-1 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400" dir="auto">
                        <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
                        <span>Needs verifying{it.verification_note ? `: ${it.verification_note}` : ""}</span>
                      </p>
                    )}
                  </div>
                  {it.source === "assistant" && (
                    <span title="Written by Sara" className="shrink-0 text-muted-foreground">
                      <SparklesIcon className="size-3.5" />
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-3 text-sm text-muted-foreground">No notes yet.</p>
        )
      ) : (
        <div className="space-y-3 rounded-lg border border-border/60 bg-card/90 p-4">
          {items.map((it, n) => (
            <div key={it.id ?? `new-${n}`} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={it.kind}
                  onChange={(e) => set(n, { kind: e.target.value as NoteKind })}
                  className="h-8 rounded-md border border-input bg-card px-2 text-sm"
                  aria-label="Kind"
                >
                  {NOTE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={it.needs_verification}
                    onChange={(e) => set(n, { needs_verification: e.target.checked })}
                  />
                  Needs verifying
                </label>
                <div className="ml-auto flex gap-1">
                  <Button type="button" variant="ghost" size="icon" disabled={n === 0} onClick={() => move(n, -1)} aria-label="Up">
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={n === items.length - 1}
                    onClick={() => move(n, 1)}
                    aria-label="Down"
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setItems(items.filter((_, k) => k !== n))}
                    aria-label="Remove note"
                  >
                    <XIcon />
                  </Button>
                </div>
              </div>
              <textarea
                value={it.body}
                onChange={(e) => set(n, { body: e.target.value })}
                rows={Math.min(10, Math.max(2, Math.ceil(it.body.length / 90)))}
                dir="auto"
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm leading-relaxed"
              />
              {it.needs_verification && (
                <Input
                  value={it.verification_note}
                  onChange={(e) => set(n, { verification_note: e.target.value })}
                  placeholder="What needs checking"
                  dir="auto"
                />
              )}
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setItems([...items, { kind: "point", body: "", needs_verification: false, verification_note: "" }])
              }
            >
              <PlusIcon /> Add note
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={save} disabled={pending}>
                {pending ? "Saving…" : "Save topic"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
