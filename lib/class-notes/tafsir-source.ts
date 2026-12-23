/**
 * Which tafsīr each passage of a note is taken from — read off the note, never
 * inferred.
 *
 * The approved draft closes every passage with its source in its own brackets:
 *
 *     ۲۔ ہدایت اور توحید
 *     موسیٰؑ کو کتاب … نہ بنائیں۔ 〔مفہومِ آیت〕
 *     اللہ کو واحد کارساز ماننا … 〔معارف القرآن〕
 *
 * That mark, and only that mark, is what goes in the corner. A tafsīr merely
 * mentioned inside a sentence is not a citation of it, so a passage without a
 * mark shows no source at all: a guess in that corner would read as one.
 */
export const TAFSIR_NAMES = ["احسن البیان", "معارف القرآن", "تبیان القرآن"] as const;

export const SHARED_LABEL = "مشترک";

const MARK = /\s*〔([^〔〕]+)〕\s*$/;
const HEADING = /^([۰-۹٠-٩0-9]{1,3})۔\s*(.+)$/;
/** The passage says itself that all three hold it. */
const ALL_THREE = /تینوں\s+(?:تفاسیر|تفسیر)/;

export type TafsirPassage = {
  text: string;
  /** What the draft's own mark says; null when it carries none. */
  label: string | null;
  /** For a shared passage, whose it is — empty when the note does not say. */
  names: string[];
};

export type TafsirNote = {
  /** The number the note opens with ("۲۔ …"), when it opens with one. */
  number: number | null;
  heading: string | null;
  passages: TafsirPassage[];
};

export function readNumber(s: string): number {
  return Number(
    s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))),
  );
}

function passage(line: string): TafsirPassage {
  const mark = line.match(MARK);
  if (!mark) return { text: line, label: null, names: [] };
  const text = line.slice(0, mark.index).trimEnd();
  const label = mark[1].trim();
  const listed = TAFSIR_NAMES.filter((n) => label.includes(n));
  if (label.startsWith(SHARED_LABEL)) {
    return { text, label: SHARED_LABEL, names: listed.length ? listed : ALL_THREE.test(text) ? [...TAFSIR_NAMES] : [] };
  }
  if (listed.length > 1) return { text, label: SHARED_LABEL, names: listed };
  return { text, label, names: [] };
}

/** A note as its heading and its passages; null when it marks no sources. */
export function parseTafsirNote(body: string): TafsirNote | null {
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.some((l) => MARK.test(l))) return null;
  const head = MARK.test(lines[0]) ? null : lines[0].match(HEADING);
  return {
    number: head ? readNumber(head[1]) : null,
    heading: head ? head[2] : null,
    passages: (head ? lines.slice(1) : lines).map(passage),
  };
}

/** The topic that sums up the whole sūra, as against one of its pages. */
export function isSurahSummary(title: string): boolean {
  return /^خلاص[ہۂةه]ٔ?\s*سور/.test(title.trim());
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
