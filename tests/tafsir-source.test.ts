import { describe, expect, it } from "vitest";

import {
  attributionText,
  isSurahSummary,
  looksUrdu,
  tafsirSource,
  unbreakable,
} from "@/lib/class-notes/tafsir-source";

const mark = (body: string) => {
  const a = tafsirSource(body);
  return a ? attributionText(a) : null;
};

describe("tafsirSource", () => {
  // A tafsīr's name must not break across lines, so the space inside it is
  // unbreakable. The separators between names are ordinary and may break.
  const name = unbreakable;

  it("takes the one tafsīr the note names, in full", () => {
    expect(mark("۲۔ ہدایت اور توحید: … معارف القرآن اللہ کو واحد کارساز ماننے کو …")).toBe(name("معارف القرآن"));
    expect(mark("۳۔ نوحؑ کی مثال: … احسن البیان اس یاد دہانی کو …")).toBe(name("احسن البیان"));
    expect(mark("تبیان القرآن میں براق کی روایت سے استدلال ہے۔")).toBe(name("تبیان القرآن"));
  });

  it("writes a shared point once, with the tafsīrs it belongs to beside it", () => {
    expect(mark("تینوں تفاسیر کے مطابق یہ جسمانی سفر تھا۔")).toBe(
      `مشترک: ${name("احسن البیان")}، ${name("معارف القرآن")}، ${name("تبیان القرآن")}`,
    );
    expect(
      mark("احسن البیان رومی ٹیٹس کا قول نقل کرتا ہے، معارف القرآن بابلی تباہی پر گفتگو کرتا ہے۔"),
    ).toBe(`مشترک: ${name("احسن البیان")}، ${name("معارف القرآن")}`);
  });

  it("marks nothing when the note names no tafsīr, rather than guessing one", () => {
    expect(mark("۵۔ پہلی گرفت: قرآن نے حملہ آور کا نام نہیں بتایا۔")).toBeNull();
    expect(mark("")).toBeNull();
  });
});

describe("looksUrdu", () => {
  it("knows Urdu from English", () => {
    expect(looksUrdu("قرآن سب سے سیدھی راہ دکھاتا ہے")).toBe(true);
    expect(looksUrdu("The ledger is balanced")).toBe(false);
    expect(looksUrdu("تفسیری نوٹ ایک ہی آیت 17:9 سے جڑے گا")).toBe(true);
  });
});

describe("isSurahSummary", () => {
  it("knows the sūra's summary from a page of it", () => {
    expect(isSurahSummary("خلاصۂ سورت")).toBe(true);
    expect(isSurahSummary("سورۂ بنی اسرائیل — خلاصہ")).toBe(true);
    expect(isSurahSummary("سورۂ بنی اسرائیل | صفحہ ۲۵۵ | آیات ۱ تا ۹")).toBe(false);
  });
});
