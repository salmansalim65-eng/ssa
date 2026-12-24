import { describe, expect, it } from "vitest";

import { TAJ_INDEX, mushafBackHref } from "@/lib/class-notes/back-href";

describe("back from a page of the muṣḥaf", () => {
  const CLASS = "05512a05-56c9-477f-a551-2191c51a327b";

  it("returns to the class the page was opened from", () => {
    expect(mushafBackHref(CLASS)).toBe(`/class-notes?class=${CLASS}`);
  });

  it("returns to the list of imported pages when it came from there", () => {
    expect(mushafBackHref(undefined)).toBe(TAJ_INDEX);
    expect(mushafBackHref(null)).toBe(TAJ_INDEX);
    expect(mushafBackHref("")).toBe(TAJ_INDEX);
  });

  it("will not follow anything that is not a class", () => {
    expect(mushafBackHref("../../etc")).toBe(TAJ_INDEX);
    expect(mushafBackHref("https://example.com")).toBe(TAJ_INDEX);
  });
});
