import { describe, expect, it } from "vitest";

import { NOTES_PATH, backToNotes } from "@/lib/notes/onenote-callback";

describe("where the sign-in comes back to", () => {
  it("always lands on My Notes", () => {
    expect(backToNotes(null)).toBe(NOTES_PATH);
    expect(backToNotes("جڑ گیا").startsWith(`${NOTES_PATH}?`)).toBe(true);
  });

  it("carries Microsoft's word as a message, not as a destination", () => {
    const sneaky = "https://evil.example.com/steal";
    const to = backToNotes(sneaky);
    expect(to.startsWith(`${NOTES_PATH}?onenote=`)).toBe(true);
    expect(to).not.toContain("//evil.example.com");
    expect(decodeURIComponent(to.split("=")[1])).toBe(sneaky);
  });

  it("keeps a long complaint from running away with the address", () => {
    expect(backToNotes("x".repeat(500)).length).toBeLessThan(260);
  });
});
