/**
 * The Taj Company sixteen-line muṣḥaf: which printing it is, and what is true
 * of every page of it.
 *
 * This is the printing read across Pakistan, so it is the one a class here
 * follows. Its pages are the PRINTED book — the calligraphy is the
 * calligrapher's, nothing is re-set in a font — rendered from the teacher's
 * own PDF in their own browser, and they come with every ayah's position on
 * the page already measured and checked against that page's own ink.
 *
 * That last part is why this edition and not another. Lighting an ayah needs
 * to know where it sits in the picture, and there is no honest way to guess
 * that across five hundred pages: a rule that is right on the page you looked
 * at and a line out on the next one is worse than no highlight at all. The
 * measurements live in taj-pdf.ts, and a page that could not be measured is
 * simply absent from them.
 */
export const TAJ_EDITION = "taj16" as const;
export const TAJ_LABEL = "تاج کمپنی — ۱۶ سطری";
/** page 1 is the cover; the Qur'an itself runs to the end. */
export const TAJ_FIRST_PAGE = 2;
export const TAJ_LAST_PAGE = 549;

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
