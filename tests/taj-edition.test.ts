import { describe, expect, it } from "vitest";

import { TAJ_FIRST_PAGE, TAJ_LAST_PAGE, paraOf } from "@/lib/class-notes/taj-edition";
import { hasPdfBoxes, pdfBoxes, pdfPages } from "@/lib/class-notes/taj-pdf";

describe("paraOf", () => {
  it("puts a page in the para it is printed in", () => {
    expect(paraOf(1)).toBe(1);
    expect(paraOf(20)).toBe(1);
    expect(paraOf(21)).toBe(2);
    expect(paraOf(123)).toBe(7);
    expect(paraOf(549)).toBe(30);
  });
});

describe("the measured pages", () => {
  it("are all inside the printing", () => {
    const pages = pdfPages();
    expect(pages.length).toBeGreaterThan(400);
    expect(Math.min(...pages)).toBeGreaterThanOrEqual(TAJ_FIRST_PAGE);
    expect(Math.max(...pages)).toBeLessThanOrEqual(TAJ_LAST_PAGE);
  });

  it("say so when a page was never measured, rather than guessing one", () => {
    expect(hasPdfBoxes(123)).toBe(true);
    expect(hasPdfBoxes(9999)).toBe(false);
    expect(pdfBoxes(9999)).toBeNull();
  });

  it("keep every box inside the page and the right way up", () => {
    for (const page of pdfPages()) {
      const { boxes, order } = pdfBoxes(page)!;
      expect(order.length).toBeGreaterThan(0);
      for (const key of order) {
        expect(key).toMatch(/^\d+:\d+$/);
        for (const b of boxes[key]) {
          expect(b.x0).toBeGreaterThanOrEqual(0);
          expect(b.y0).toBeGreaterThanOrEqual(0);
          expect(b.x1).toBeLessThanOrEqual(1);
          expect(b.y1).toBeLessThanOrEqual(1);
          expect(b.x1).toBeGreaterThan(b.x0);
          expect(b.y1).toBeGreaterThan(b.y0);
        }
      }
    }
  });

  it("carry an ayah that breaks across pages on both of them", () => {
    // 6:70 ends page 123 and opens page 124.
    expect(pdfBoxes(123)!.order).toContain("6:70");
    expect(pdfBoxes(124)!.order[0]).toBe("6:70");
  });
});
