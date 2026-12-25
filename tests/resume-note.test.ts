import { describe, expect, it } from "vitest";

import { resumeNote } from "@/lib/notes/resume-note";

describe("what a paused import tells the person", () => {
  it("says their notes are safe and to press again", () => {
    const said = resumeNote();
    expect(said).toContain("saved");
    expect(said).toContain("Bring notes in");
  });

  it("says roughly when, in seconds or minutes, when Microsoft named a time", () => {
    expect(resumeNote(45)).toContain("45 seconds");
    expect(resumeNote(300)).toContain("5 minutes");
    expect(resumeNote(90)).toContain("2 minutes");
  });

  it("never shows the raw error", () => {
    for (const s of [resumeNote(), resumeNote(30), resumeNote(600)]) {
      expect(s).not.toContain("429");
      expect(s).not.toContain("Graph");
      expect(s).not.toContain("20166");
    }
  });
});
