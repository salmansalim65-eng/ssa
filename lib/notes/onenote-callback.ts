/**
 * Where Microsoft's answer sends the person: back to My Notes, inside SSA.
 *
 * Always a path of this app's own, never anything that came in the request. A
 * sign-in callback that forwards to an address a stranger chose is how an open
 * redirect is built, so what arrives from Microsoft is only ever carried as a
 * MESSAGE in the query, and the destination is fixed here.
 */
export const NOTES_PATH = "/notes";

export function backToNotes(said: string | null | undefined): string {
  const message = (said ?? "").toString().slice(0, 200);
  return message ? `${NOTES_PATH}?onenote=${encodeURIComponent(message)}` : NOTES_PATH;
}
