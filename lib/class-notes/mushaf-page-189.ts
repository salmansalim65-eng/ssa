/**
 * Sūrat al-Anʿām, page 189 of the muṣḥaf — the trial page.
 *
 * The Arabic is NOT here. It is on the scan, set by the calligrapher, and
 * re-typing it would put a second, slightly different Qur'ān on the screen
 * beside the first. The only Arabic in this file is the one ayah whose
 * translation is shown, quoted so the reader can see what is being translated.
 *
 * The page carries the tail of 68, the whole of 69 and 70, and the opening of
 * 71 — so two of its four sections say where the rest of their ayah is.
 *
 * Where each ayah sits on the scan is NOT here either: that belongs to the
 * scan, and lives on the page's row (core.class_mushaf_pages.ayah_boxes).
 */

export type AyahSection = {
  /** "6:69" — sūra and ayah. A page can hold the end of one sūra and the
   *  start of the next, so an ayah number alone does not name an ayah. */
  key: string;
  surahNumber: number;
  ayah: number;
  /** The heading this ayah's notes were given in class. Absent on a page that
   *  has been brought in from a printing but not yet taught. */
  title?: string;
  body?: string;
  /** Which tafsīr the point is taken from. */
  source?: string;
  /** Said when the ayah does not begin or end on this page. */
  spans?: string;
  /** The ayah itself, for the translation panel. Only where one is shown. */
  arabic?: string;
  translation?: string;
  /**
   * What the class has written about THIS ayah, from the class notes.
   *
   * Tied to the ayah and not to the page, so it follows the ayah into any
   * printing — and so a page that carries the end of one sūra and the start of
   * the next shows each ayah's own notes and never the other's. Empty means
   * the ayah has not been taught yet, which is said rather than filled in: a
   * translation is not a tafsīr and is never shown in its place.
   */
  notes?: readonly AyahNote[];
};

export type AyahNote = {
  /** point, example or reference — the class's own kinds. */
  kind: string;
  body: string;
  /** The corner mark the approved draft gave this passage, where it gave one. */
  sourceLabel?: string;
  /** The class and topic it was written under, so it can be found again. */
  from?: string;
  needsVerification?: boolean;
};

export const PAGE_189 = {
  pageNumber: 189,
  surah: "سورۃ الاٴنعام",
  juz: "وَاِذَا سَمِعُوْا",
  heading: "سورۂ انعام | صفحہ ۱۸۹ | آیات ۶۸ تا ۷۱",
  /** Sūra number, for the recitation of a single ayah. */
  surahNumber: 6,
  sections: [
    {
      key: "6:68",
      surahNumber: 6,
      ayah: 68,
      title: "جب اللہ کی آیت کا مذاق اڑایا جائے",
      body:
        "اگر مجلس میں اللہ کی آیت کا مذاق ہو تو وہاں سے الگ ہو جائیں، یہاں تک کہ گفتگو بدل جائے۔ " +
        "بھول سے وہیں رہ جائیں تو یاد آتے ہی اٹھ جائیں۔",
      source: "تفسیر طبری، الأنعام: ۶۸",
      spans: "اس صفحے پر آیت کا آخری حصہ ہے۔",
    },
    {
      key: "6:69",
      surahNumber: 6,
      ayah: 69,
      title: "دوسروں کا حساب اور اپنی ذمہ داری",
      body:
        "اہلِ تقویٰ دوسروں کے اعمال کے جواب دہ نہیں، مگر نصیحت کی ذمہ داری اپنی جگہ ہے۔ " +
        "طبری نے اس موقع پر مجلس سے الگ ہونے کا بھی تنبیہ بتایا ہے۔ " +
        "قرطبی نے یہ توجیہ بھی نقل کی ہے کہ انہیں زبانی طور پر سمجھایا جائے؛ اگر وہ نہ مانیں تو ان کا حساب اللہ پر ہے۔",
      source: "تفسیر طبری اور تفسیر قرطبی، الأنعام: ۶۹",
      arabic:
        "وَمَا عَلَى الَّذِينَ يَتَّقُونَ مِنْ حِسَابِهِم مِّن شَيْءٍ وَلَـٰكِن ذِكْرَىٰ لَعَلَّهُمْ يَتَّقُونَ",
      translation:
        "اور جو لوگ اللہ سے ڈرتے ہیں، ان پر ان لوگوں کے حساب کی کوئی ذمہ داری نہیں۔ البتہ نصیحت کریں، تاکہ وہ بھی بچیں۔",
    },
    {
      key: "6:70",
      surahNumber: 6,
      ayah: 70,
      title: "دنیا کے دھوکے سے قرآن کے ذریعے خبردار کرنا",
      body:
        "دین کو کھیل بنا لینے والوں کی روش سے الگ رہنے اور انہیں اسی قرآن سے خبردار کرنے کا حکم ہے۔ " +
        "دنیا کی دلکشی جواب دہی ٹال نہیں سکتی۔ " +
        "آیت بتاتی ہے کہ ان کے لیے وہاں نہ مددگار ہوگا، نہ سفارشی، نہ فدیہ قبول ہوگا۔",
      source: "تفسیر طبری، الأنعام: ۷۰",
      arabic:
        "وَذَرِ الَّذِينَ اتَّخَذُوا دِينَهُمْ لَعِبًا وَلَهْوًا وَغَرَّتْهُمُ الْحَيَاةُ الدُّنْيَا ۚ وَذَكِّرْ بِهِ أَن تُبْسَلَ نَفْسٌ بِمَا كَسَبَتْ لَيْسَ لَهَا مِن دُونِ اللَّهِ وَلِيٌّ وَلَا شَفِيعٌ وَإِن تَعْدِلْ كُلَّ عَدْلٍ لَّا يُؤْخَذْ مِنْهَا ۗ أُولَـٰئِكَ الَّذِينَ أُبْسِلُوا بِمَا كَسَبُوا ۖ لَهُمْ شَرَابٌ مِّنْ حَمِيمٍ وَعَذَابٌ أَلِيمٌ بِمَا كَانُوا يَكْفُرُونَ",
      translation:
        "اور ان لوگوں کو چھوڑ دیجیے جنہوں نے اپنے دین کو کھیل اور تماشا بنا لیا، اور دنیا کی زندگی نے انہیں دھوکے میں ڈال دیا۔ " +
        "اور اس قرآن کے ذریعے نصیحت کیجیے، کہیں کوئی جان اپنے کیے میں گرفتار نہ ہو جائے — اس کے لیے اللہ کے سوا نہ کوئی مددگار ہوگا نہ سفارشی، " +
        "اور اگر وہ ہر طرح کا بدلہ دے ڈالے تو بھی اس سے قبول نہ کیا جائے گا۔ یہی وہ لوگ ہیں جو اپنے کیے میں گرفتار ہوئے؛ " +
        "ان کے لیے کھولتا ہوا پانی اور درد ناک عذاب ہے، کیونکہ وہ انکار کرتے رہے۔",
    },
    {
      key: "6:71",
      surahNumber: 6,
      ayah: 71,
      title: "ہدایت کے بعد الٹے پاؤں نہ لوٹنا",
      body:
        "جو ہستیاں نفع یا نقصان نہیں پہنچا سکتیں، انہیں اللہ کے سوا پکارنے کی نفی ہے۔ " +
        "ہدایت چھوڑنے والے کی مثال راستہ کھو کر حیران ہو جانے والے شخص جیسی ہے۔ " +
        "طبری نے سدی سے وہ مثال نقل کی ہے جس میں ساتھی اسے اصل راستے کی طرف بلا رہے ہیں۔ اصل ہدایت اللہ کی ہدایت ہے۔",
      source: "تفسیر طبری، الأنعام: ۷۱",
      spans: "اس آیت کا آخری حصہ اگلے صفحے پر ہے۔",
    },
  ] satisfies AyahSection[],
} as const;

/**
 * The geometry measured against the scan this trial was built from, used when
 * the uploaded page carries none of its own. Fractions of the image, 0..1.
 */
export const PAGE_189_DEFAULT_BOXES: Record<string, { x0: number; y0: number; x1: number; y1: number }[]> = {
  "6:68": [{ x0: 0.0332, y0: 0.0462, x1: 0.9653, y1: 0.1175 }],
  "6:69": [
    { x0: 0.0332, y0: 0.1175, x1: 0.9653, y1: 0.186 },
    { x0: 0.2755, y0: 0.186, x1: 0.9653, y1: 0.2531 },
  ],
  "6:70": [
    { x0: 0.0332, y0: 0.186, x1: 0.2755, y1: 0.2531 },
    { x0: 0.0332, y0: 0.2531, x1: 0.9653, y1: 0.5916 },
    { x0: 0.4491, y0: 0.5916, x1: 0.9653, y1: 0.6594 },
  ],
  "6:71": [
    { x0: 0.0332, y0: 0.5916, x1: 0.4491, y1: 0.6594 },
    { x0: 0.0332, y0: 0.6594, x1: 0.9653, y1: 0.9329 },
  ],
};
