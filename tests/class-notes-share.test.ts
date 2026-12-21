import { describe, expect, it } from "vitest";

import {
  cleanUrl,
  mailtoHref,
  plainText,
  topicShareText,
  whatsappHref,
} from "@/lib/class-notes/share";

describe("cleanUrl", () => {
  it("drops the parameters that only say where a link was copied from", () => {
    expect(cleanUrl("https://quran.com/ar/2:201/tafsirs/ar-tafsir-al-tabari?utm_source=chatgpt.com")).toBe(
      "https://quran.com/ar/2:201/tafsirs/ar-tafsir-al-tabari",
    );
    expect(cleanUrl("https://sunnah.com/muslim:1467?fbclid=abc&gclid=def")).toBe("https://sunnah.com/muslim:1467");
  });

  it("keeps the parameters that say what a link points at", () => {
    expect(cleanUrl("https://quran.ksu.edu.sa/tafseer/qortobi/sura2-aya201.html?page=3&utm_source=x")).toBe(
      "https://quran.ksu.edu.sa/tafseer/qortobi/sura2-aya201.html?page=3",
    );
  });

  it("leaves alone anything it cannot parse", () => {
    expect(cleanUrl("not a url")).toBe("not a url");
  });
});

describe("plainText", () => {
  it("flattens a markdown link into words a chat can show", () => {
    expect(plainText("[جامع البيان، تفسير البقرة ٢٠١](<https://quran.com/ar/2:201?utm_source=chatgpt.com>)")).toBe(
      "جامع البيان، تفسير البقرة ٢٠١ — https://quran.com/ar/2:201",
    );
  });

  it("handles a link written without the angle brackets", () => {
    expect(plainText("[بغوی](https://quran.com/x?utm_source=chatgpt.com)")).toBe("بغوی — https://quran.com/x");
  });

  it("keeps a bare link, tidied", () => {
    expect(plainText("صحیح مسلم ١٤٦٧: https://sunnah.com/muslim:1467?utm_source=chatgpt.com")).toBe(
      "صحیح مسلم ١٤٦٧: https://sunnah.com/muslim:1467",
    );
  });

  it("falls back to the bare link when the label is empty", () => {
    expect(plainText("[](<https://islamweb.org/ar/library/content/203/256/>)")).toBe(
      "https://islamweb.org/ar/library/content/203/256/",
    );
  });

  it("does not touch the words themselves", () => {
    const body = "خلاصہ: اس دعا میں دنیا کی ہر جائز اور حقیقی بھلائی مانگی گئی ہے۔";
    expect(plainText(body)).toBe(body);
  });
});

describe("topicShareText", () => {
  const TOPIC = {
    topicTitle: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً — البقرہ ٢٠١",
    className: "تفسیر",
    date: "15/12/2026",
    bodies: [
      "خلاصہ: اس دعا میں دنیا کی ہر جائز بھلائی مانگی گئی ہے۔",
      "١۔ عافیت: قتادہؓ سے منقول ہے۔ [قرطبی](<https://quran.ksu.edu.sa/x?utm_source=chatgpt.com>)",
    ],
  };

  it("heads the message with what it is and where it came from", () => {
    expect(topicShareText(TOPIC)).toBe(
      "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً — البقرہ ٢٠١\n" +
        "تفسیر · 15/12/2026\n\n" +
        "خلاصہ: اس دعا میں دنیا کی ہر جائز بھلائی مانگی گئی ہے۔\n\n" +
        "١۔ عافیت: قتادہؓ سے منقول ہے۔ قرطبی — https://quran.ksu.edu.sa/x",
    );
  });

  it("leaves out a note that is only whitespace", () => {
    const text = topicShareText({ ...TOPIC, bodies: ["   ", "ایک بات"] });
    expect(text.endsWith("ایک بات")).toBe(true);
    expect(text).not.toContain("\n\n\n");
  });

  it("copes with a class that has no name or date", () => {
    expect(topicShareText({ topicTitle: "عنوان", className: "", date: "", bodies: [] })).toBe("عنوان");
  });
});

describe("the share links", () => {
  it("builds WhatsApp's own link, encoded", () => {
    expect(whatsappHref("سلام & ایک")).toBe("https://wa.me/?text=%D8%B3%D9%84%D8%A7%D9%85%20%26%20%D8%A7%DB%8C%DA%A9");
  });

  it("leaves the mail for the person to address", () => {
    const href = mailtoHref("عنوان", "متن");
    expect(href.startsWith("mailto:?subject=")).toBe(true);
    expect(href).toContain("&body=");
  });
});
