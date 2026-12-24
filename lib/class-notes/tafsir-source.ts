/**
 * Which tafsīr a note is taking its point from — read off the saved draft,
 * never inferred.
 *
 * A reading screen wants the source in the corner of each passage, not a
 * paragraph of prose to hunt through. But the attribution has to be the
 * note's OWN: these notes name their tafsīr inside the sentence ("معارف
 * القرآن یہ گنجائش بھی بتاتا ہے…"), and that naming is what is shown. A note
 * that names none gets NO label, because the alternative is a guess, and a
 * guess in the corner of a tafsīr note reads as a citation.
 *
 * A point that more than one of them carries — or that says so itself ("تینوں
 * تفاسیر کے مطابق") — is marked shared ONCE, with the tafsīrs it belongs to
 * named beside it rather than the point being repeated under each.
 */
export const TAFSIR_NAMES = ["احسن البیان", "معارف القرآن", "تبیان القرآن"] as const;
export type TafsirName = (typeof TAFSIR_NAMES)[number];

/** The note says itself that it is drawing on all of them. */
const ALL_THREE = /تینوں\s+تفاسیر|تینوں\s+تفسیر/;

export const SHARED_LABEL = "مشترک";

export type Attribution = { shared: boolean; names: readonly TafsirName[] };

/** What this note says about where its point comes from, or null if nothing. */
export function tafsirSource(body: string): Attribution | null {
  if (!body) return null;
  const named = TAFSIR_NAMES.filter((n) => body.includes(n));
  // "all three" is the note's own word for it, so all three are named.
  if (ALL_THREE.test(body)) return { shared: true, names: TAFSIR_NAMES };
  if (named.length === 0) return null;
  return { shared: named.length > 1, names: named };
}

/**
 * The corner mark, as one line: a name, or "shared" and the tafsīrs it covers.
 *
 * A shared claim is written ONCE, here, with the tafsīrs that carry it named
 * after it — not repeated under each of them.
 */
export function attributionText(a: Attribution): string {
  const whole = a.names.map(unbreakable);
  return a.shared ? `${SHARED_LABEL}: ${whole.join("، ")}` : whole[0];
}

/**
 * A tafsīr's name is one thing, so it is kept on one line.
 *
 * The mark can wrap — on a phone three names will not sit on one line — but it
 * must wrap BETWEEN names. «تبیان القرآن» split across two lines reads as two
 * half-titles, so the space inside a name is made unbreakable while the
 * separators between names stay ordinary.
 */
export function unbreakable(name: string): string {
  return name.replace(/ /g, "\u00a0");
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

/** A topic that is the sūra's summary rather than a page of it. */
export function isSurahSummary(title: string): boolean {
  return /خلاص[ۂہے]?\s*(سورت|سورۂ|سورة)?/.test(title) && /خلاص/.test(title);
}
