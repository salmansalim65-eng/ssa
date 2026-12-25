import { describe, expect, it } from "vitest";

import { droppedNote, pageText } from "@/lib/notes/onenote-text";

describe("a OneNote page as text", () => {
  it("keeps the words and the lines they were on", () => {
    const { text } = pageText(
      "<html><head><title>x</title></head><body><div><p>پہلی سطر</p><p>دوسری سطر</p></div></body></html>",
    );
    expect(text).toBe("پہلی سطر\nدوسری سطر");
  });

  it("brings a table's words across, row by row", () => {
    const { text, dropped } = pageText(
      "<table><tr><td>نام</td><td>شناخت</td></tr><tr><td>احمد</td><td>۱۲۳</td></tr></table>",
    );
    expect(text).toBe("نام\tشناخت\nاحمد\t۱۲۳");
    expect(dropped.tables).toBe(1);
  });

  it("counts what it could not bring, instead of pretending", () => {
    const { dropped } = pageText(
      '<p>متن</p><img src="a.png"><img src="b.png"><object data-attachment="x.pdf"></object>',
    );
    expect(dropped.images).toBe(2);
    expect(dropped.attachments).toBe(1);
    expect(droppedNote(dropped)).toContain("۲ تصویر");
    expect(droppedNote(dropped)).toContain("۱ منسلک فائل");
  });

  it("says nothing when nothing was left behind", () => {
    const { dropped } = pageText("<p>سادہ صفحہ</p>");
    expect(droppedNote(dropped)).toBeNull();
  });

  it("turns entities back into characters and tidies blank lines", () => {
    const { text } = pageText("<p>a &amp; b&nbsp;c</p><p></p><p></p><p>d</p>");
    expect(text).toBe("a & b c\n\nd");
  });

  it("never lets a tag through as text", () => {
    const { text } = pageText('<p>safe</p><script>alert("x")</script><style>p{}</style>');
    expect(text).toBe("safe");
  });
});
