/**
 * What an import should do to each page, decided before anything is written.
 *
 * Pressing the button a second time must not make a second copy of every page,
 * and must not write over a page the person has since corrected here. Both
 * follow from two things remembered on each imported page: which OneNote page
 * it came from, and the text exactly as it arrived.
 *
 *   nothing here yet                  → make it
 *   the body differs from what came   → the person edited it; LEAVE IT
 *   OneNote has not changed it since  → nothing to do, and nothing to fetch
 *   otherwise                         → bring the new text
 *
 * The middle rule is the important one. An import that silently replaced an
 * edited page would destroy work that only exists here, and the person would
 * have no way of knowing. So an edited page is reported, not written.
 */

export type Existing = {
  id: string;
  sourceId: string;
  /** The page as it stands in My Notes now. */
  body: string;
  /** The text as it was imported, or null for a page written here by hand. */
  importedBody: string | null;
  /** What OneNote said when it was last taken — written only once the page is
   *  FULLY in, pictures and all. Null means the last run did not finish it. */
  changedAt: string | null;
  /**
   * A page that came in with neither text nor a single file.
   *
   * It may be an empty page in OneNote, or it may be a page whose pictures
   * never arrived because the run stopped between writing the words and
   * fetching them. The two cannot be told apart from here, so it is looked at
   * again: if OneNote really has nothing, nothing changes and the cost is one
   * request; if it has pictures, they finally come.
   */
  looksUnfinished?: boolean;
};

export type Incoming = {
  sourceId: string;
  title: string;
  /** OneNote's own lastModifiedDateTime. */
  changedAt: string;
};

export type Decision =
  | { verb: "create"; page: Incoming }
  | { verb: "update"; page: Incoming; id: string }
  | { verb: "unchanged"; page: Incoming; id: string }
  | { verb: "kept"; page: Incoming; id: string };

export function planPages(existing: readonly Existing[], incoming: readonly Incoming[]): Decision[] {
  const bySource = new Map(existing.map((e) => [e.sourceId, e]));
  return incoming.map((page) => {
    const was = bySource.get(page.sourceId);
    if (!was) return { verb: "create", page };
    // Edited here since it arrived — the person's own work wins.
    if (was.importedBody !== null && was.body !== was.importedBody) {
      return { verb: "kept", page, id: was.id };
    }
    if (was.looksUnfinished) return { verb: "update", page, id: was.id };
    if (was.changedAt && was.changedAt === page.changedAt) {
      return { verb: "unchanged", page, id: was.id };
    }
    return { verb: "update", page, id: was.id };
  });
}

export type Tally = { created: number; updated: number; unchanged: number; kept: number };

export function tally(decisions: readonly Decision[]): Tally {
  const t: Tally = { created: 0, updated: 0, unchanged: 0, kept: 0 };
  for (const d of decisions) {
    if (d.verb === "create") t.created += 1;
    else if (d.verb === "update") t.updated += 1;
    else if (d.verb === "unchanged") t.unchanged += 1;
    else t.kept += 1;
  }
  return t;
}
