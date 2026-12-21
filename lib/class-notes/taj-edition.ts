/**
 * The Taj Company sixteen-line muṣḥaf, and where its pages come from.
 *
 * This is the printing read across Pakistan, so it is the one a class here
 * follows. Its pages are SCANS of the printed book — the calligraphy is the
 * calligrapher's, nothing is re-set in a font — and they arrive with every
 * ayah's position on the page already measured and checked by hand.
 *
 * That last part is why this edition and not another. Lighting an ayah needs
 * to know where it sits in the picture, and there is no honest way to guess
 * that across five hundred pages: a rule that is right on the page you looked
 * at and a line out on the next one is worse than no highlight at all.
 *
 * The dataset is MIT-licensed and its pages are a public scan. Even so they
 * are copied into the company's own private storage rather than linked, so a
 * page keeps working whether or not anything outside is still there.
 */
export const TAJ_EDITION = "taj16" as const;
export const TAJ_LABEL = "تاج کمپنی — ۱۶ سطری";
/** page 1 is the cover; the Qur'an itself runs to the end. */
export const TAJ_FIRST_PAGE = 2;
/** Pages per import run: each page is a file fetched, stored and recorded,
 *  and a request that tries five hundred of them dies halfway with no way to
 *  say what got through. */
export const PAGES_PER_RUN = 10;
export const TAJ_LAST_PAGE = 549;

const BASE =
  "https://raw.githubusercontent.com/legeRise/quran-indopak-ayah-coordinates/main/all_paras_150mb_pack";

/** Where the Arabic and the Urdu beside the page come from. */
const QURAN_API = "https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions";
export const ARABIC_EDITION = "ara-quranindopak";
export const URDU_EDITION = "urd-fatehmuhammadja";
export const URDU_TRANSLATOR = "فتح محمد جالندھری";

export const arabicUrl = () => `${QURAN_API}/${ARABIC_EDITION}.json`;
export const urduUrl = () => `${QURAN_API}/${URDU_EDITION}.json`;

/** The first page of each para, so a page can find the folder that holds it. */
const PARA_FIRST_PAGE = [
  1, 21, 39, 57, 75, 93, 111, 129, 147, 165, 183, 201, 219, 237, 255, 273, 291, 309, 327, 345, 363,
  381, 399, 417, 435, 453, 471, 489, 509, 529,
] as const;

/** Which para a page of this printing falls in. */
export function paraOf(page: number): number {
  let para = 1;
  for (let i = 0; i < PARA_FIRST_PAGE.length; i++) if (page >= PARA_FIRST_PAGE[i]) para = i + 1;
  return para;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");

export function pageImageUrl(page: number): string {
  return `${BASE}/para_${pad(paraOf(page), 2)}/page_${pad(page, 3)}.webp`;
}

export function pageBoxesUrl(page: number): string {
  return `${BASE}/para_${pad(paraOf(page), 2)}/page_${pad(page, 3)}.json`;
}

/** One ayah's box on a page, as the dataset gives it: fractions of the image. */
export type DatasetBox = {
  refKey: string;
  surahNumber: number;
  ayahNumber: number;
  lineNumber: number;
  bbox: { x: number; y: number; width: number; height: number };
};

export type DatasetPage = { pageNumber: number; image: string; ayahBoxes: DatasetBox[] };

/**
 * The dataset's `{x, y, width, height}` in the reader's `{x0, y0, x1, y1}`,
 * keyed by "6:70" and kept in reading order.
 *
 * An ayah that runs over a page break has its own boxes on each page and only
 * those, so each page lights the part of it that is actually printed there.
 */
export function toReaderBoxes(page: DatasetPage) {
  const boxes: Record<string, { x0: number; y0: number; x1: number; y1: number }[]> = {};
  const order: string[] = [];
  const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1e5) / 1e5;

  for (const b of page.ayahBoxes) {
    if (!boxes[b.refKey]) {
      boxes[b.refKey] = [];
      order.push(b.refKey);
    }
    boxes[b.refKey].push({
      x0: round(b.bbox.x),
      y0: round(b.bbox.y),
      x1: round(b.bbox.x + b.bbox.width),
      y1: round(b.bbox.y + b.bbox.height),
    });
  }
  return { boxes, order };
}
