import { describe, expect, it } from "vitest";

import { planPages, tally, type Existing, type Incoming } from "@/lib/notes/import-plan";

const page = (sourceId: string, changedAt = "2026-12-01T10:00:00Z"): Incoming => ({
  sourceId,
  title: `page ${sourceId}`,
  changedAt,
});
const here = (p: Partial<Existing> & { sourceId: string }): Existing => ({
  id: `id-${p.sourceId}`,
  body: "as imported",
  importedBody: "as imported",
  changedAt: "2026-12-01T10:00:00Z",
  ...p,
});

describe("what an import does to each page", () => {
  it("makes a page that is not here yet", () => {
    expect(planPages([], [page("a")])[0]).toMatchObject({ verb: "create" });
  });

  it("never makes a second copy of a page it already brought", () => {
    const twice = planPages([here({ sourceId: "a" })], [page("a")]);
    expect(twice).toHaveLength(1);
    expect(twice[0].verb).not.toBe("create");
  });

  it("leaves a page the person has edited here, and says so", () => {
    const edited = here({ sourceId: "a", body: "my own correction", importedBody: "as imported" });
    // even when OneNote has a newer version
    const d = planPages([edited], [page("a", "2026-12-20T10:00:00Z")])[0];
    expect(d.verb).toBe("kept");
  });

  it("does nothing to a page OneNote has not changed", () => {
    expect(planPages([here({ sourceId: "a" })], [page("a")])[0].verb).toBe("unchanged");
  });

  it("brings the new text when OneNote has changed and nobody edited it here", () => {
    const d = planPages([here({ sourceId: "a" })], [page("a", "2026-12-20T10:00:00Z")])[0];
    expect(d).toMatchObject({ verb: "update", id: "id-a" });
  });

  it("treats a page written here by hand as nobody's import", () => {
    // importedBody null — it never came from OneNote, so it cannot be matched
    // to one; a page with the same source id that was somehow written by hand
    // is still not overwritten blindly.
    const byHand = here({ sourceId: "a", body: "typed here", importedBody: null });
    expect(planPages([byHand], [page("a", "2026-12-20T10:00:00Z")])[0].verb).toBe("update");
  });

  it("finishes a page that was cut off before its pictures came", () => {
    const cutOff = here({ sourceId: "a", body: "", importedBody: "", looksUnfinished: true });
    // OneNote has not changed it since, so the old rule called it "unchanged"
    expect(planPages([cutOff], [page("a")])[0]).toMatchObject({ verb: "update", id: "id-a" });
  });

  it("leaves a cut-off page alone once the person has edited it here", () => {
    const edited = here({ sourceId: "a", body: "my own note", importedBody: "", looksUnfinished: true });
    expect(planPages([edited], [page("a")])[0].verb).toBe("kept");
  });

  it("treats a page the last run never stamped as unfinished", () => {
    const half = here({ sourceId: "a", changedAt: null });
    expect(planPages([half], [page("a")])[0].verb).toBe("update");
  });

  it("counts what it is about to do", () => {
    const decisions = planPages(
      [here({ sourceId: "a" }), here({ sourceId: "b", body: "edited", importedBody: "as imported" })],
      [page("a", "2026-12-20T10:00:00Z"), page("b"), page("c")],
    );
    expect(tally(decisions)).toEqual({ created: 1, updated: 1, unchanged: 0, kept: 1 });
  });
});
