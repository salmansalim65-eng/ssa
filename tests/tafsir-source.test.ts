import { describe, expect, it } from "vitest";

import { isSurahSummary, looksUrdu, parseTafsirNote } from "@/lib/class-notes/tafsir-source";

describe("parseTafsirNote", () => {
  it("reads the heading and gives each passage the source marked on it", () => {
    expect(parseTafsirNote("۲۔ ہدایت اور توحید\nحکم یہ تھا۔ 〔مفہومِ آیت〕\nشکر کا تقاضا ہے۔ 〔معارف القرآن〕")).toEqual({
      number: 2,
      heading: "ہدایت اور توحید",
      passages: [
        { text: "حکم یہ تھا۔", label: "مفہومِ آیت", names: [] },
        { text: "شکر کا تقاضا ہے۔", label: "معارف القرآن", names: [] },
      ],
    });
  });

  it("names the three on a shared passage that says all three hold it", () => {
    const p = parseTafsirNote("تینوں تفاسیر اسے جسمانی سفر سمجھتی ہیں۔ 〔مشترک〕")!.passages[0];
    expect(p.label).toBe("مشترک");
    expect(p.names).toEqual(["احسن البیان", "معارف القرآن", "تبیان القرآن"]);
  });

  it("does not guess who shares a passage that does not say", () => {
    expect(parseTafsirNote("یہ بات کہی گئی ہے۔ 〔مشترک〕")!.passages[0].names).toEqual([]);
  });

  it("takes a mark naming two as shared between those two", () => {
    const p = parseTafsirNote("ایک بات۔ 〔احسن البیان، معارف القرآن〕")!.passages[0];
    expect(p).toMatchObject({ label: "مشترک", names: ["احسن البیان", "معارف القرآن"] });
  });

  it("keeps an unmarked line, with no source, and never borrows its neighbour's", () => {
    const n = parseTafsirNote("معارف القرآن کا ذکر۔\nدوسری بات۔ 〔احسن البیان〕")!;
    expect(n.passages[0]).toEqual({ text: "معارف القرآن کا ذکر۔", label: null, names: [] });
  });

  it("leaves a note with no marks as it is", () => {
    expect(parseTafsirNote("معارف القرآن یہ گنجائش بھی بتاتا ہے")).toBeNull();
    expect(parseTafsirNote("")).toBeNull();
  });
});

describe("isSurahSummary", () => {
  it("knows the summary from the pages", () => {
    expect(isSurahSummary("خلاصۂ سورۂ بنی اسرائیل")).toBe(true);
    expect(isSurahSummary("خلاصہ سورت")).toBe(true);
    expect(isSurahSummary("سورۂ بنی اسرائیل | صفحہ ۲۵۵ | آیات ۱ تا ۹")).toBe(false);
  });
});

describe("looksUrdu", () => {
  it("knows Urdu from English", () => {
    expect(looksUrdu("قرآن سب سے سیدھی راہ دکھاتا ہے")).toBe(true);
    expect(looksUrdu("The ledger is balanced")).toBe(false);
    // a stray Latin word inside an Urdu note is still an Urdu note
    expect(looksUrdu("تفسیری نوٹ ایک ہی آیت 17:9 سے جڑے گا")).toBe(true);
  });
});
