import { describe, expect, it } from "vitest";

import { resumeNote } from "@/lib/notes/resume-note";

describe("what a paused import tells the person", () => {
  it("says their notes are safe and to press again", () => {
    const said = resumeNote();
    expect(said).toContain("محفوظ ہے");
    expect(said).toContain("دوبارہ");
  });

  it("says roughly when, in seconds or minutes, when Microsoft named a time", () => {
    expect(resumeNote(45)).toContain("۴۵ سیکنڈ");
    expect(resumeNote(300)).toContain("۵ منٹ");
    expect(resumeNote(90)).toContain("۲ منٹ");
  });

  it("never shows the raw error", () => {
    for (const s of [resumeNote(), resumeNote(30), resumeNote(600)]) {
      expect(s).not.toContain("429");
      expect(s).not.toContain("Graph");
      expect(s).not.toContain("20166");
    }
  });
});
