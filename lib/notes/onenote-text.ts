/**
 * A OneNote page as plain text, and an honest account of what was left behind.
 *
 * My Notes keeps a page as text today, so a page that is more than text cannot
 * arrive whole. The answer is not to fake it: the text comes across, and the
 * things that could not — a picture, a table's layout, a file clipped into the
 * page, handwriting — are COUNTED and said, so nobody discovers a month later
 * that half a page is missing and never knew.
 *
 * A table is not dropped, though. Its words are real text and losing them
 * would lose the page's meaning, so its cells are brought across row by row,
 * separated by tabs, with a note that the layout is gone.
 */

export type Dropped = {
  /** Pictures on the page — including photographs of pages and screenshots. */
  images: number;
  /** Files clipped into the page (a PDF, a spreadsheet) — the file itself. */
  attachments: number;
  /** Handwriting and drawings; OneNote keeps these as ink, not as text. */
  ink: number;
  /** Tables whose words came across but whose layout did not. */
  tables: number;
};

export type Extracted = { text: string; dropped: Dropped };

const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

/** Turn the entities a OneNote page uses back into characters. */
function unescapeHtml(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

export function pageText(html: string): Extracted {
  const dropped: Dropped = {
    images: count(html, /<img\b/gi),
    // OneNote clips a file into a page as <object data-attachment="…">
    attachments: count(html, /<object\b/gi),
    ink: count(html, /data-tag="[^"]*ink|<ink\b|InkML/gi),
    tables: count(html, /<table\b/gi),
  };

  let s = html;
  // Everything that is not the page's words
  s = s.replace(/<head\b[\s\S]*?<\/head>/gi, "");
  s = s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<!--[\s\S]*?-->/g, "");

  // A cell break is a tab, a row break and a block break are newlines, so the
  // words keep the order they were read in.
  s = s.replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, "\t");
  s = s.replace(/<\/tr>/gi, "\n");
  s = s.replace(/<br\b[^>]*>/gi, "\n");
  s = s.replace(/<\/(p|div|li|h[1-6]|table|ul|ol|blockquote)>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "• ");

  s = s.replace(/<[^>]+>/g, "");
  s = unescapeHtml(s);

  s = s
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^[ \t]+/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { text: s, dropped };
}

/** What was left behind, in one line — or nothing, when nothing was. */
export function droppedNote(d: Dropped): string | null {
  const parts: string[] = [];
  if (d.images) parts.push(`${arabicDigits(d.images)} تصویر`);
  if (d.attachments) parts.push(`${arabicDigits(d.attachments)} منسلک فائل`);
  if (d.ink) parts.push("ہاتھ کی لکھائی");
  if (d.tables) parts.push(`${arabicDigits(d.tables)} جدول (متن آ گیا، خانے نہیں)`);
  return parts.length ? parts.join("، ") : null;
}

const AR_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
function arabicDigits(n: number) {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}
