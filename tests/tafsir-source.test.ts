import { describe, expect, it } from "vitest";

import { looksUrdu, tafsirSource } from "@/lib/class-notes/tafsir-source";

describe("tafsirSource", () => {
  it("takes the one tafsīr the note names", () => {
    expect(tafsirSource("۲۔ ہدایت اور توحید: … معارف القرآن اللہ کو واحد کارساز ماننے کو …")).toBe(
      "معارف القرآن",
    );
    expect(tafsirSource("۳۔ نوحؑ کی مثال: … احسن البیان اس یاد دہانی کو …")).toBe("احسن البیان");
    expect(tafsirSource("تبیان القرآن میں براق کی روایت سے استدلال ہے۔")).toBe("تبیان القرآن");
  });

  it("marks a point shared when the note says all three carry it", () => {
    expect(tafsirSource("تینوں تفاسیر کے مطابق یہ جسمانی سفر تھا۔")).toBe("مشترک");
  });

  it("marks a point shared when it names more than one", () => {
    expect(
      tafsirSource("احسن البیان رومی ٹیٹس کا قول نقل کرتا ہے، معارف القرآن بابلی تباہی پر گفتگو کرتا ہے۔"),
    ).toBe("مشترک");
  });

  it("labels nothing when the note names no tafsīr, rather than guessing one", () => {
    expect(tafsirSource("۵۔ پہلی گرفت: قرآن نے حملہ آور کا نام نہیں بتایا۔")).toBeNull();
    expect(tafsirSource("")).toBeNull();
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
