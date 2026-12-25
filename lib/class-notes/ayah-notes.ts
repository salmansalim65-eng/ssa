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

export type NoteRow = {
  ayah_key: string | null;
  kind: string;
  body: string;
  needs_verification?: boolean | null;
  source_label?: string | null;
  topic?: { title: string } | null;
};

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
      sourceLabel: row.source_label?.trim() || undefined,
      from: row.topic?.title ?? undefined,
      needsVerification: Boolean(row.needs_verification),
    });
    out.set(key, list);
  }
  return out;
}
