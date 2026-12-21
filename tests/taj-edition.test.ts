import { describe, expect, it } from "vitest";

import { paraOf, pageBoxesUrl, pageImageUrl, toReaderBoxes } from "@/lib/class-notes/taj-edition";

describe("paraOf", () => {
  it("puts a page in its own para", () => {
    expect(paraOf(1)).toBe(1);
    expect(paraOf(20)).toBe(1);
    expect(paraOf(21)).toBe(2);
    expect(paraOf(123)).toBe(7);
    expect(paraOf(128)).toBe(7);
    expect(paraOf(129)).toBe(8);
    expect(paraOf(549)).toBe(30);
  });
});

describe("page urls", () => {
  it("pads the para and the page the way the dataset does", () => {
    expect(pageImageUrl(123)).toMatch(/para_07\/page_123\.webp$/);
    expect(pageBoxesUrl(7)).toMatch(/para_01\/page_007\.json$/);
  });
});

describe("toReaderBoxes", () => {
  const page = {
    pageNumber: 123,
    image: "page_123.webp",
    ayahBoxes: [
      { refKey: "6:69", surahNumber: 6, ayahNumber: 69, lineNumber: 13, bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 } },
      { refKey: "6:69", surahNumber: 6, ayahNumber: 69, lineNumber: 14, bbox: { x: 0.4, y: 0.25, width: 0.5, height: 0.05 } },
      { refKey: "6:70", surahNumber: 6, ayahNumber: 70, lineNumber: 14, bbox: { x: 0.0, y: 0.25, width: 0.4, height: 0.05 } },
    ],
  };

  it("turns width and height into a far edge", () => {
    const { boxes } = toReaderBoxes(page);
    expect(boxes["6:69"]).toEqual([
      { x0: 0.1, y0: 0.2, x1: 0.4, y1: 0.25 },
      { x0: 0.4, y0: 0.25, x1: 0.9, y1: 0.3 },
    ]);
  });

  it("keeps one ayah's runs together and the page in reading order", () => {
    const { boxes, order } = toReaderBoxes(page);
    expect(order).toEqual(["6:69", "6:70"]);
    expect(boxes["6:69"]).toHaveLength(2);
    expect(boxes["6:70"]).toHaveLength(1);
  });

  it("never lets a box run off the page", () => {
    const { boxes } = toReaderBoxes({
      ...page,
      ayahBoxes: [
        { refKey: "2:1", surahNumber: 2, ayahNumber: 1, lineNumber: 1, bbox: { x: 0.8, y: 0.9, width: 0.5, height: 0.5 } },
      ],
    });
    expect(boxes["2:1"][0]).toEqual({ x0: 0.8, y0: 0.9, x1: 1, y1: 1 });
  });
});
