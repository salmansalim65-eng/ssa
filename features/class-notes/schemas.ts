import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

export const classHeaderSchema = z.object({
  course: z.string().trim().min(1, "Enter the course").max(200),
  title: z.string().trim().min(1, "Enter the class title").max(300),
  class_date: isoDate,
});
export type ClassHeaderInput = z.infer<typeof classHeaderSchema>;

export const newClassSchema = classHeaderSchema.extend({
  topics: z.array(z.string().trim().min(1).max(300)).max(60).default([]),
});
export type NewClassInput = z.input<typeof newClassSchema>;

export const NOTE_KINDS = ["point", "example", "reference"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/**
 * The ayah a note explains, "17:1". Never a page number: a page belongs to a
 * printing, an ayah to the Qur'an — and one page can carry two sūras, so a
 * page would hang a sūra's notes on its neighbour's ayahs.
 */
export const AYAH_KEY = /^\d{1,3}:\d{1,3}$/;
const ayahKey = z
  .string()
  .trim()
  .max(9)
  .refine((v) => v === "" || AYAH_KEY.test(v), 'Write the ayah as "surah:ayah", e.g. 17:1')
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const noteItemSchema = z.object({
  id: z.string().uuid().optional(),
  kind: z.enum(NOTE_KINDS),
  body: z.string().trim().min(1).max(8000),
  needs_verification: z.boolean(),
  verification_note: z.string().trim().max(1000).nullable().optional(),
  ayah_key: ayahKey,
});
export type NoteItemInput = z.infer<typeof noteItemSchema>;

export const topicNotesSchema = z.array(noteItemSchema).max(400);
