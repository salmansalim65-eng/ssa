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

export type Extracted = { text: string; dropped: Dropped; assets: Asset[] };

/**
 * A picture or a clipped file on the page, and where OneNote keeps it.
 *
 * The address is a Graph resource that only this person's token can read, so
 * it is fetched on the server and stored here — never linked to from a page,
 * which would break the moment the token expired and would leak the address
 * in the meantime.
 */
export type Asset = {
  kind: "image" | "file";
  /** The Graph URL of the bytes. */
  url: string;
  /** OneNote's own resource id, so the same picture is not stored twice. */
  resourceId: string;
  name: string;
  contentType: string | null;
};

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

const ATTR = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"));
  return m ? m[1] : null;
};

/** The id OneNote gives the bytes: …/onenote/resources/{id}/$value */
const resourceIdOf = (url: string): string | null => {
  const m = url.match(/\/resources\/([^/?]+)/i);
  return m ? m[1] : null;
};

/**
 * The pictures and clipped files on a page, with the address of each.
 *
 * `data-fullres-src` is OneNote's original, untouched copy; `src` is the
 * smaller one it shows. The original is taken, because a scan of a document
 * that has been shrunk for the screen is not a scan of a document any more.
 */
export function pageAssets(html: string): Asset[] {
  const out: Asset[] = [];
  const seen = new Set<string>();

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const url = ATTR(tag, "data-fullres-src") || ATTR(tag, "src");
    if (!url) continue;
    const id = resourceIdOf(url);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const type = ATTR(tag, "data-fullres-src-type") || ATTR(tag, "data-src-type");
    const ext = (type ?? "image/png").split("/")[1]?.split("+")[0] ?? "png";
    out.push({ kind: "image", url, resourceId: id, name: `${id.slice(0, 8)}.${ext}`, contentType: type });
  }

  for (const tag of html.match(/<object\b[^>]*>/gi) ?? []) {
    const url = ATTR(tag, "data");
    if (!url) continue;
    const id = resourceIdOf(url);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      kind: "file",
      url,
      resourceId: id,
      name: ATTR(tag, "data-attachment") || `${id.slice(0, 8)}.bin`,
      contentType: ATTR(tag, "type"),
    });
  }

  return out;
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

  return { text: s, dropped, assets: pageAssets(html) };
}

/** What was left behind, in one line — or nothing, when nothing was. */
export function droppedNote(d: Dropped): string | null {
  // Pictures and clipped files are no longer left behind — they are stored
  // and shown under the page — so they are not listed here. What is still
  // beyond reach is handwriting, which OneNote keeps as ink and not as text,
  // and a table's layout.
  const parts: string[] = [];
  if (d.ink) parts.push("ہاتھ کی لکھائی (PDF بنا کر خود لگائیں)");
  if (d.tables) parts.push(`${arabicDigits(d.tables)} جدول (متن آ گیا، خانے نہیں)`);
  return parts.length ? parts.join("، ") : null;
}

const AR_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
function arabicDigits(n: number) {
  return String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}
