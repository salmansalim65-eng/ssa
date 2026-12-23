/**
 * Where each ayah sits on a page of the Taj PDF.
 *
 * The pages first imported here came from a public dataset, and that dataset's
 * pages are a PHONE CAPTURE of the printed book: a watermark across the page,
 * a slight skew, and a different size on every page. Readable, but not the
 * book. The same printing exists as a clean PDF, so the pages shown are now
 * rendered from that instead.
 *
 * The geometry could not come with them: the PDF's pages are scans with no
 * text in them, and the only measured ayah positions in existence were
 * measured on the phone capture. So they were carried across — for each page,
 * the capture's sixteen ruled lines and the PDF's sixteen ruled lines were
 * each found from the ink itself, and every box was moved from the line it sat
 * on in the one to the same line in the other.
 *
 * What that buys is honesty about failure. A page whose own ruling could not be
 * read, or whose boxes did not land on sixteen lines, is NOT in this file.
 * Nothing is interpolated and nothing is averaged from its neighbours: a page
 * either has geometry that was checked against its own ink, or it has none and
 * says so.
 *
 * The numbers are fractions of the whole rendered page, [x0, y0, x1, y1], so
 * they hold at any zoom and whatever width the page is drawn at. An ayah is a
 * LIST of boxes because it runs to the end of a line and continues at the
 * right of the next; an ayah split over a page break appears on both pages
 * with only the part printed on each.
 */
import data from "./taj16-boxes.json";

export type Box = { x0: number; y0: number; x1: number; y1: number };

const PAGES = data as Record<string, Record<string, number[][]>>;

export const TAJ_PDF_SOURCE =
  "Taj Company 16-line PDF · ayah geometry carried from legeRise/quran-indopak-ayah-coordinates (MIT)";

/** Does this page have geometry that was checked against its own ink? */
export function hasPdfBoxes(page: number): boolean {
  return Object.hasOwn(PAGES, String(page));
}

/** Every page that does, in order. */
export function pdfPages(): number[] {
  return Object.keys(PAGES)
    .map(Number)
    .sort((a, b) => a - b);
}

/** A page's ayahs, in reading order, with their boxes — or null if unchecked. */
export function pdfBoxes(page: number): { boxes: Record<string, Box[]>; order: string[] } | null {
  const raw = PAGES[String(page)];
  if (!raw) return null;
  const boxes: Record<string, Box[]> = {};
  const order: string[] = [];
  for (const [key, runs] of Object.entries(raw)) {
    order.push(key);
    boxes[key] = runs.map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 }));
  }
  return { boxes, order };
}
