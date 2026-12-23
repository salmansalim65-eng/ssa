/**
 * Whether a notebook is a tafsīr one — the only kind taught off the muṣḥaf.
 *
 * Decided by the course's own name, in either script and however it is spelt,
 * because that is what somebody types when they make the course. There is no
 * other mark on a course, and adding one would mean a setting that has to be
 * remembered and kept. A course named for anything else simply does not get
 * the muṣḥaf button, which on a fiqh or a language notebook is clutter asking
 * to be pressed by mistake.
 */
const WORDS = ["tafseer", "tafsir", "tafsīr", "tafsee", "تفسیر", "تفسير"];

export function isTafsir(name: string | null | undefined): boolean {
  if (!name) return false;
  const n = name.toLowerCase();
  return WORDS.some((w) => n.includes(w));
}
