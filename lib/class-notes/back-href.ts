/**
 * Where "back" goes from a page of the muṣḥaf.
 *
 * A reader arrives at a page from the class it belongs to — its tab in Class
 * Notes — so that is where back returns them, with that same tab chosen. It
 * used to return to the list of imported pages, which is the screen for
 * bringing pages IN: a place nobody was coming from, and a dead end for
 * somebody reading a lesson.
 *
 * The list keeps its own way in, so a reader who did arrive from it goes back
 * to it.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TAJ_INDEX = "/class-notes/mushaf/taj";

export function mushafBackHref(fromClass: string | undefined | null): string {
  return fromClass && UUID.test(fromClass) ? `/class-notes?class=${fromClass}` : TAJ_INDEX;
}
