import { describe, expect, it } from "vitest";

import { isTafsir } from "@/lib/class-notes/tafsir";

describe("isTafsir", () => {
  it("knows a tafsīr course however it is written", () => {
    expect(isTafsir("TAFSEER")).toBe(true);
    expect(isTafsir("Tafsir ul Quran")).toBe(true);
    expect(isTafsir("درسِ تفسیر")).toBe(true);
    expect(isTafsir("التفسير")).toBe(true);
  });

  it("leaves every other notebook alone", () => {
    expect(isTafsir("Mufti ubaid Class")).toBe(false);
    expect(isTafsir("Test Course")).toBe(false);
    expect(isTafsir("Fiqh")).toBe(false);
    expect(isTafsir("")).toBe(false);
    expect(isTafsir(undefined)).toBe(false);
  });
});
