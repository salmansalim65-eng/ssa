"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CheckIcon,
  Loader2Icon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { NotebookPanes } from "@/app/(app)/class-notes/notebook-panes";
import {
  addPage,
  addSection,
  deletePage,
  deleteSection,
  loadPage,
  renameSection,
  savePage,
  setSectionColour,
  type NotebookKind,
  type PageRow,
  type Section,
} from "@/features/notes/actions";
import { cn } from "@/lib/utils";
import { PageFiles } from "./page-files";

/*
 * A personal notebook, in the shape a notebook has: the tabs across the top,
 * the pages down the side, and the open page filling the middle.
 *
 * It is the same shape as Class Notes on purpose. Somebody who keeps notes
 * here already knows where everything is, and two different-looking notebooks
 * in one system is one notebook too many to learn.
 *
 * A page is a box of text, because the notes being moved in were written
 * somewhere else and arrive by being pasted. Nothing is formatted for them and
 * nothing is taken away: what is pasted is what is kept.
 */

const SWATCHES = [
  "#0ea5e9", "#f59e0b", "#2563eb", "#14b8a6", "#22c55e",
  "#06b6d4", "#64748b", "#db2777", "#84cc16", "#a855f7",
  "#ef4444", "#8b5cf6",
] as const;

export function PersonalNotebook({ sections, pages, kind = "notes" }: { sections: Section[]; pages: PageRow[]; kind?: NotebookKind }) {
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const [pageId, setPageId] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const section = sections.find((s) => s.id === sectionId) ?? sections[0] ?? null;
  const colour = section?.colour ?? "#64748b";
  const mine = useMemo(() => pages.filter((p) => p.section_id === section?.id), [pages, section?.id]);

  const found = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return null;
    return pages.filter((p) => p.title.toLowerCase().includes(needle));
  }, [pages, q]);

  return (
    <div className="space-y-3">
      <SectionTabs kind={kind} sections={sections} activeId={section?.id ?? ""} onPick={(id) => { setSectionId(id); setPageId(null); }} />

      {sections.length === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          {kind === "lecture" ? "No lectures yet. Create a subject with New section, then add a page for each lecture." : "No sections yet. Start with New section above."}
        </p>
      ) : (
        <NotebookPanes
          borderColour={colour}
          topics={
            <div className="space-y-2 p-3">
              {/* Which section is open, and the way to throw it away.
                  Deleting one used to live inside a panel that opens on a
                  DOUBLE TAP on its tab — findable if you already know, and on
                  a phone not findable at all. It is here now, beside the
                  section's own name, where somebody looking for it will look.
                  The double-tap panel keeps it too, with renaming and colour. */}
              {section && (
                <div className="flex items-center gap-2 border-b pb-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: section.colour }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto" title={section.name}>
                    {section.name}
                  </span>
                  <DeleteSectionButton
                    section={section}
                    onGone={() => {
                      setSectionId("");
                      setPageId(null);
                    }}
                  />
                </div>
              )}
              {section && <NewPageForm sectionId={section.id} onMade={setPageId} />}
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search pages"
                  className="h-8 w-full rounded-md border bg-background pl-8 text-sm"
                />
              </div>
              <ul className="space-y-1">
                {(found ?? mine).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPageId(p.id);
                        if (found) setSectionId(p.section_id);
                      }}
                      className={cn(
                        "block w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm",
                        p.id === pageId ? "bg-accent font-medium" : "hover:bg-muted/60",
                      )}
                      dir="auto"
                      title={p.title}
                    >
                      {p.title}
                    </button>
                  </li>
                ))}
                {(found ?? mine).length === 0 && (
                  <li className="px-1 py-2 text-xs text-muted-foreground">
                    {found ? "Nothing found." : "No pages in this section yet."}
                  </li>
                )}
              </ul>
            </div>
          }
          notes={pageId ? <PageEditor key={pageId} id={pageId} onGone={() => setPageId(null)} /> : <Empty />}
        />
      )}
    </div>
  );
}

/**
 * Throw away the open section, and everything in it.
 *
 * The same question as the panel on the tab asks, word for word, because it
 * is the same deed and a different wording would make it look like a
 * different, smaller one. It is a real button with room for a thumb, not an
 * icon hidden behind a gesture.
 */
function DeleteSectionButton({ section, onGone }: { section: Section; onGone: () => void }) {
  const [busy, start] = useTransition();

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (!confirm(`"${section.name}" and all its pages will be deleted. Are you sure?`)) return;
        start(async () => {
          const r = await deleteSection(section.id);
          if (r && "error" in r && r.error) {
            alert(r.error);
            return;
          }
          onGone();
        });
      }}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-destructive/40 px-2.5 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-60"
      title="Delete this section and all its pages"
    >
      {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <Trash2Icon className="size-3.5" />}
      Delete section
    </button>
  );
}

function Empty() {
  return (
    <div className="p-10 text-center text-sm text-muted-foreground">
      Pick a page on the right, or make a new one.
    </div>
  );
}

/** The coloured tabs along the top, as a notebook has them. */
function SectionTabs({
  kind,
  sections,
  activeId,
  onPick,
}: {
  sections: Section[];
  activeId: string;
  kind: NotebookKind;
  onPick: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const make = () =>
    start(async () => {
      const r = await addSection(name, kind);
      if (!("error" in r)) {
        setName("");
        setAdding(false);
        onPick(r.id);
      }
    });

  return (
    <div className="flex flex-wrap items-end gap-1.5">
      {sections.map((s) => {
        const on = s.id === activeId;
        return (
          <div key={s.id} className="group relative">
            <button
              type="button"
              onClick={() => onPick(s.id)}
              onDoubleClick={() => setEditing(s.id)}
              aria-current={on ? "page" : undefined}
              className={cn(
                "max-w-48 shrink-0 truncate rounded-t-md px-4 text-sm whitespace-nowrap text-white transition-all",
                on ? "py-2.5 font-semibold shadow-sm" : "py-2 opacity-80 hover:opacity-100",
              )}
              style={{ backgroundColor: s.colour }}
              dir="auto"
              title={`${s.name} — double-tap to rename`}
            >
              {s.name}
            </button>
            {editing === s.id && <SectionEditor section={s} onDone={() => setEditing(null)} />}
          </div>
        );
      })}

      {adding ? (
        <span className="mb-1 flex items-center gap-1">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") make();
              if (e.key === "Escape") setAdding(false);
            }}
            placeholder="Section name"
            className="h-8 w-40 rounded-md border bg-background px-2 text-sm"
            dir="auto"
          />
          <button type="button" onClick={make} disabled={busy} className="rounded-md border p-1.5 hover:bg-accent">
            {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
          </button>
          <button type="button" onClick={() => setAdding(false)} className="rounded-md border p-1.5 hover:bg-accent">
            <XIcon className="size-3.5" />
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mb-1 inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-3 text-xs hover:bg-accent"
        >
          <PlusIcon className="size-3.5" /> New section
        </button>
      )}
    </div>
  );
}

/** Rename, re-colour, or throw the whole tab away. */
function SectionEditor({ section, onDone }: { section: Section; onDone: () => void }) {
  const [name, setName] = useState(section.name);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement | null>(null);

  // a click anywhere else closes it, the way a small menu should
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onDone();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onDone]);

  return (
    <div ref={box} className="absolute top-full left-0 z-20 mt-1 w-64 space-y-2 rounded-lg border bg-popover p-3 shadow-md">
      <div className="flex items-center gap-1">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") start(async () => { await renameSection(section.id, name); onDone(); });
          }}
          className="h-8 w-full rounded-md border bg-background px-2 text-sm"
          dir="auto"
        />
        <button
          type="button"
          onClick={() => start(async () => { await renameSection(section.id, name); onDone(); })}
          disabled={busy}
          className="rounded-md border p-1.5 hover:bg-accent"
          aria-label="Save name"
        >
          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <PencilIcon className="size-3.5" />}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <PaletteIcon className="size-3.5 text-muted-foreground" />
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => start(async () => { await setSectionColour(section.id, c); onDone(); })}
            className="size-5 rounded-full ring-offset-1 ring-offset-popover hover:ring-2"
            style={{ backgroundColor: c }}
            aria-label={c}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          if (!confirm(`"${section.name}" and all its pages will be deleted. Are you sure?`)) return;
          start(async () => { await deleteSection(section.id); onDone(); });
        }}
        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-destructive/40 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10"
      >
        <Trash2Icon className="size-3.5" /> Delete section
      </button>
    </div>
  );
}

function NewPageForm({ sectionId, onMade }: { sectionId: string; onMade: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [busy, start] = useTransition();

  const make = () =>
    start(async () => {
      const r = await addPage(sectionId, title);
      if (!("error" in r)) {
        setTitle("");
        onMade(r.id);
      }
    });

  return (
    <div className="flex items-center gap-1">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && make()}
        placeholder="New page"
        className="h-8 w-full rounded-md border bg-background px-2 text-sm"
        dir="auto"
      />
      <button
        type="button"
        onClick={make}
        disabled={busy}
        className="shrink-0 rounded-md border p-1.5 hover:bg-accent"
        aria-label="Create page"
      >
        {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <PlusIcon className="size-3.5" />}
      </button>
    </div>
  );
}

/**
 * The open page.
 *
 * It saves when told to, not as you type: a note being pasted in from
 * somewhere else arrives in pieces, and a page that writes itself to the
 * database on every keystroke would store every half of it.
 */
function PageEditor({ id, onGone }: { id: string; onGone: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void loadPage(id).then((p) => {
      if (!alive || !p) return;
      setTitle(p.title);
      setBody(p.body);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  const save = () =>
    start(async () => {
      const r = await savePage(id, title, body);
      setSaved("error" in r ? r.error! : "Saved");
    });

  if (!loaded)
    return (
      <div className="flex items-center justify-center p-10 text-sm text-muted-foreground">
        <Loader2Icon className="mr-2 size-4 animate-spin" /> opening…
      </div>
    );

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => { setTitle(e.target.value); setSaved(null); }}
          className="min-w-0 flex-1 rounded-md border-0 bg-transparent px-0 text-xl font-semibold outline-none focus:ring-0"
          dir="auto"
          placeholder="Title"
        />
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {busy ? <Loader2Icon className="size-4 animate-spin" /> : <CheckIcon className="size-4" />} Save
        </button>
        <button
          type="button"
          onClick={() => {
            if (!confirm("This page will be deleted. Are you sure?")) return;
            start(async () => { await deletePage(id); onGone(); });
          }}
          className="rounded-md border border-destructive/40 p-1.5 text-destructive hover:bg-destructive/10"
          aria-label="Delete page"
        >
          <Trash2Icon className="size-4" />
        </button>
      </div>

      {saved && <p className="text-xs text-muted-foreground">{saved}</p>}

      <textarea
        value={body}
        onChange={(e) => { setBody(e.target.value); setSaved(null); }}
        placeholder="Write here — or copy a note from your old notebook and paste it in."
        className="min-h-[50vh] flex-1 resize-y rounded-lg border bg-background p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        dir="auto"
      />

      {/* Under the words, what the page carries with them. */}
      <PageFiles key={id} pageId={id} />
    </div>
  );
}
