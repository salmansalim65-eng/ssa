/**
 * Where a page's pictures and files are kept, and how big one may be.
 *
 * These are plain values rather than part of the server actions beside them:
 * a "use server" module may export nothing but async functions, and the
 * browser needs the bucket's name to upload straight into it.
 */
export const BUCKET = "note-files";

/** The most one attached file may be. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export type NoteFile = {
  id: string;
  name: string;
  kind: "image" | "file";
  source: "onenote" | "manual";
  contentType: string | null;
  sizeBytes: number;
  /** Signed for an hour; never a lasting address. */
  url: string | null;
};
