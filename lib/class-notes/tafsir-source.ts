/**
 * Which tafsīr a note is taking its point from — read off the note, never
 * inferred.
 *
 * A reading screen wants the source in the corner of each point, not a paragraph
 * of prose to hunt through. But the attribution has to be the note's OWN: these
 * notes name their tafsīr inside the sentence ("معارف القرآن یہ گنجائش بھی بتاتا
 * ہے…"), and that naming is what is shown. A note that names none gets NO label,
 * because the alternative is a guess, and a guess in the corner of a tafsīr note
 * reads as a citation.
 *
 * A point that more than one of them carries — or that says so itself ("تینوں
 * تفاسیر کے مطابق") — is shared, and is marked shared once rather than listed
 * three times.
 */
export const TAFSIR_NAMES = ["احسن البیان", "معارف القرآن", "تبیان القرآن"] as const;
export type TafsirName = (typeof TAFSIR_NAMES)[number];

/** The note says itself that it is drawing on all of them. */
const ALL_THREE = /تینوں\s+تفاسیر|تینوں\s+تفسیر/;

export const SHARED_LABEL = "مشترک";

export function tafsirSource(body: string): string | null {
  if (!body) return null;
  const named = TAFSIR_NAMES.filter((n) => body.includes(n));
  if (ALL_THREE.test(body)) return SHARED_LABEL;
  if (named.length === 0) return null;
  if (named.length === 1) return named[0];
  return SHARED_LABEL;
}

/**
 * Is this written in Urdu? Arabic-script letters against Latin ones.
 *
 * It decides whether a note is set in nastaʿlīq at reading size. Class Notes
 * also holds classes taught in English, and a 24px nastaʿlīq line would be the
 * wrong answer for those — so the text itself is asked, not the course.
 */
export function looksUrdu(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin;
}
