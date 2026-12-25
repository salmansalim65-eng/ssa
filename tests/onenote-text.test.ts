import { describe, expect, it } from "vitest";

import { droppedNote, pageAssets, pageText } from "@/lib/notes/onenote-text";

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

  it("says nothing when nothing was left behind", () => {
    const { dropped } = pageText("<p>سادہ صفحہ</p>");
    expect(droppedNote(dropped)).toBeNull();
  });

  it("still names what cannot be carried at all", () => {
    const { dropped } = pageText('<p>متن</p><table><tr><td>a</td></tr></table><ink />');
    const note = droppedNote(dropped)!;
    expect(note).toContain("ہاتھ کی لکھائی");
    expect(note).toContain("جدول");
    // pictures and files are no longer "left behind" — they come across
    expect(note).not.toContain("تصویر");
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

const ONENOTE = `
<html><body>
  <p>پاسپورٹ کی تفصیل</p>
  <img src="https://graph.microsoft.com/v1.0/users/me/onenote/resources/1-abc!1/$value"
       data-fullres-src="https://graph.microsoft.com/v1.0/users/me/onenote/resources/1-abc!1/$value?full=1"
       data-src-type="image/png" data-fullres-src-type="image/jpeg" width="400" />
  <object data-attachment="ticket.pdf" type="application/pdf"
          data="https://graph.microsoft.com/v1.0/users/me/onenote/resources/1-def!2/$value" />
</body></html>`;

describe("the pictures and files on a page", () => {
  it("finds each one once, with its own address", () => {
    const assets = pageAssets(ONENOTE);
    expect(assets).toHaveLength(2);
    expect(assets[0]).toMatchObject({ kind: "image", resourceId: "1-abc!1", contentType: "image/jpeg" });
    expect(assets[1]).toMatchObject({ kind: "file", name: "ticket.pdf", resourceId: "1-def!2" });
  });

  it("takes OneNote's original picture, not the one shrunk for the screen", () => {
    expect(pageAssets(ONENOTE)[0].url).toContain("full=1");
  });

  it("does not store the same picture twice when a page shows it twice", () => {
    const twice = ONENOTE + ONENOTE;
    expect(pageAssets(twice).filter((a) => a.resourceId === "1-abc!1")).toHaveLength(1);
  });

  it("ignores a picture that is not a OneNote resource", () => {
    expect(pageAssets('<img src="https://example.com/a.png">')).toHaveLength(0);
  });
});
