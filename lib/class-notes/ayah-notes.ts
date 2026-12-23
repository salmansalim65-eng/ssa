/**
 * The class's notes, sorted onto the ayahs of one page.
 *
 * A note is tied to an ayah — "17:1" — and never to a page, because a page
 * belongs to a printing and an ayah belongs to the Qur'an. That is not a
 * tidiness point: page 265 of the Taj sixteen-line carries the end of Banī
 * Isrā'īl AND the opening of al-Kahf, so notes hung on the page would put one
 * sūra's tafsīr beside the other's ayahs. Here a note reaches an ayah only if
 * its key matches exactly, and an ayah of a sūra nobody has taught keeps
 * nothing.
 */
import type { AyahNote } from "./mushaf-page-189";
import { parseTafsirNote, readNumber } from "./tafsir-source";

export type NoteRow = {
  ayah_key: string | null;
  kind: string;
  body: string;
  needs_verification?: boolean | null;
  topic?: { title: string } | null;
};

/**
 * The ayah each note of a topic explains, where the topic itself says so.
 *
 * A tafsīr topic is titled with its range ("… | آیات ۱ تا ۹") and its notes are
 * numbered by ayah ("۱۔ اسراء", "۲۔ …"). When the numbers are exactly that
 * range — every ayah once, nothing over — the number IS the ayah. Anything
 * short of that (a list of five points about nine ayahs) ties nothing. A key
 * already saved on a note always stands.
 */
export function ayahsFromTopic<T extends NoteRow>(surah: number | null, title: string, items: readonly T[]): T[] {
  const range = title.match(/آیات\s*([۰-۹٠-٩0-9]+)\s*تا\s*([۰-۹٠-٩0-9]+)/);
  if (!surah || !range) return [...items];
  const [from, to] = [readNumber(range[1]), readNumber(range[2])];
  const numbers = items.map((i) => parseTafsirNote(i.body)?.number ?? null);
  const given = numbers.filter((n): n is number => n !== null).sort((a, b) => a - b);
  const whole = given.length === to - from + 1 && given.every((n, i) => n === from + i);
  if (!whole) return [...items];
  return items.map((it, i) => (it.ayah_key || numbers[i] === null ? it : { ...it, ayah_key: `${surah}:${numbers[i]}` }));
}

export function groupNotesByAyah(
  rows: readonly NoteRow[],
  keysOnPage: readonly string[],
): Map<string, AyahNote[]> {
  const allowed = new Set(keysOnPage);
  const out = new Map<string, AyahNote[]>();
  for (const row of rows) {
    const key = row.ayah_key;
    if (!key || !allowed.has(key)) continue;
    const list = out.get(key) ?? [];
    list.push({
      kind: String(row.kind),
      body: String(row.body),
      from: row.topic?.title ?? undefined,
      needsVerification: Boolean(row.needs_verification),
    });
    out.set(key, list);
  }
  return out;
}
