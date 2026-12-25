/**
 * What to tell somebody when the import stops partway.
 *
 * It stops on purpose — the run's time is up, or Microsoft asked for a wait
 * longer than the run had left. Neither is a fault of theirs and neither is
 * anything to fix, so what they are shown is what to DO: everything that came
 * in is saved, press again, and if Microsoft named a time, roughly when.
 *
 * Never the raw 429. "Microsoft Graph 429, code 20166" tells a person nothing
 * except that something broke, which is not even true.
 */
const AR = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
const urduDigits = (n: number) => String(n).replace(/\d/g, (d) => AR[Number(d)]);

export function resumeNote(resumeAfterSeconds?: number): string {
  const saved = "جو کچھ اب تک آیا وہ محفوظ ہے۔";
  if (!resumeAfterSeconds || resumeAfterSeconds <= 0) {
    return `${saved} باقی لانے کے لیے «نوٹس لائیں» دوبارہ دبا دیں۔`;
  }
  const minutes = Math.ceil(resumeAfterSeconds / 60);
  const when =
    resumeAfterSeconds < 90
      ? `${urduDigits(Math.ceil(resumeAfterSeconds))} سیکنڈ`
      : `${urduDigits(minutes)} منٹ`;
  return `${saved} Microsoft نے کچھ دیر رکنے کو کہا ہے — تقریباً ${when} بعد «نوٹس لائیں» دوبارہ دبا دیں۔`;
}
