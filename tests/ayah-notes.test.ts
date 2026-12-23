import { describe, expect, it } from "vitest";

import { ayahsFromTopic, groupNotesByAyah, type NoteRow } from "@/lib/class-notes/ayah-notes";
import { noteItemSchema } from "@/features/class-notes/schemas";

const note = (ayah: string | null, body: string): NoteRow => ({
  ayah_key: ayah,
  kind: "point",
  body,
  needs_verification: false,
  topic: { title: "درس" },
});

describe("groupNotesByAyah", () => {
  // Page 265 of the Taj sixteen-line ends Banī Isrā'īl and opens al-Kahf.
  const page265 = ["17:103", "17:111", "18:1", "18:2", "18:3"];

  it("gives an ayah only the notes written for that ayah", () => {
    const got = groupNotesByAyah([note("17:111", "آخری آیت کا نکتہ"), note("18:1", "کہف کا نکتہ")], page265);
    expect(got.get("17:111")?.map((n) => n.body)).toEqual(["آخری آیت کا نکتہ"]);
    expect(got.get("18:1")?.map((n) => n.body)).toEqual(["کہف کا نکتہ"]);
  });

  it("never lets one sūra's note reach the other sūra on the same page", () => {
    const got = groupNotesByAyah([note("17:111", "بنی اسرائیل کا نکتہ")], page265);
    expect(got.has("18:1")).toBe(false);
    expect(got.has("18:2")).toBe(false);
    expect(got.has("18:3")).toBe(false);
  });

  it("drops a note whose ayah is not on this page, and an untagged one", () => {
    const got = groupNotesByAyah([note("17:1", "پہلے صفحے کا"), note(null, "کسی آیت سے بندھا نہیں")], page265);
    expect(got.size).toBe(0);
  });

  it("keeps several notes on one ayah in the order they came", () => {
    const got = groupNotesByAyah([note("17:111", "پہلا"), note("17:111", "دوسرا")], page265);
    expect(got.get("17:111")?.map((n) => n.body)).toEqual(["پہلا", "دوسرا"]);
  });
});

describe("a note's ayah", () => {
  const parse = (ayah: string) =>
    noteItemSchema.safeParse({ kind: "point", body: "نکتہ", needs_verification: false, ayah_key: ayah });

  it("takes surah:ayah", () => {
    expect(parse("17:1").success).toBe(true);
    expect(parse("17:111").success).toBe(true);
  });

  it("refuses a page number, so a note is never hung on a printing", () => {
    expect(parse("255").success).toBe(false);
    expect(parse("17").success).toBe(false);
    expect(parse("17:").success).toBe(false);
  });

  it("treats an empty box as no ayah at all", () => {
    const r = parse("");
    expect(r.success).toBe(true);
    expect(r.success && r.data.ayah_key).toBeNull();
  });
});

describe("ayahsFromTopic", () => {
  const title = "سورۂ بنی اسرائیل | صفحہ ۲۵۵ | آیات ۱ تا ۳";
  const n = (d: string) => note(null, `${d}۔ عنوان\nبات۔ 〔معارف القرآن〕`);
  const keys = (rows: NoteRow[]) => rows.map((r) => r.ayah_key);

  it("ties numbered notes to their ayahs when they cover the title's range", () => {
    expect(keys(ayahsFromTopic(17, title, [n("۱"), n("۲"), n("۳")]))).toEqual(["17:1", "17:2", "17:3"]);
  });
  it("ties nothing when a number is missing, repeated or over", () => {
    expect(keys(ayahsFromTopic(17, title, [n("۱"), n("۲")]))).toEqual([null, null]);
    expect(keys(ayahsFromTopic(17, title, [n("۱"), n("۲"), n("۲")]))).toEqual([null, null, null]);
    expect(keys(ayahsFromTopic(17, title, [n("۱"), n("۲"), n("۳"), n("۴")]))).toEqual([null, null, null, null]);
  });
  it("ties nothing without a sūra or a range", () => {
    expect(keys(ayahsFromTopic(null, title, [n("۱"), n("۲"), n("۳")]))).toEqual([null, null, null]);
    expect(keys(ayahsFromTopic(17, "درس", [n("۱")]))).toEqual([null]);
  });
});
