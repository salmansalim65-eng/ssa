import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { importedTajPages } from "@/features/class-notes/mushaf-actions";
import { TAJ_FIRST_PAGE, TAJ_LABEL, TAJ_LAST_PAGE } from "@/lib/class-notes/taj-edition";
import { pdfPages } from "@/lib/class-notes/taj-pdf";
import { ImportPdf } from "./import-pdf";

/**
 * The imported printing: which of its pages are in, and a way to bring more.
 *
 * Nothing is imported on its own. A muṣḥaf is five hundred odd pages of
 * somebody's storage and somebody's bandwidth, and which pages a class needs
 * is the class's business, not this page's guess.
 */
export const dynamic = "force-dynamic";

const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

export default async function TajIndex() {
  if (!(await hasPermission("class_notes", "view"))) redirect("/class-notes");
  const canEdit = await hasPermission("class_notes", "edit");
  const pages = await importedTajPages();
  const measured = pdfPages();

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Class Notes · TAFSEER"
        title={TAJ_LABEL}
        backHref="/class-notes"
        description="اصل چھپا ہوا مصحف — عربی دوبارہ ٹائپ نہیں ہوئی۔ ہر آیت کے ناپ پہلے سے جانچے ہوئے ہیں۔"
      />

      {canEdit && <ImportPdf suggestFrom={pages.length ? Math.max(...pages.map((p) => p.page)) + 1 : 123} />}

      <div className="rounded-lg border bg-card p-4" dir="rtl">
        <h2 className="font-nastaliq text-lg font-bold">
          موجود صفحات <span className="text-muted-foreground">({arabicDigits(pages.length)})</span>
          {pages.some((p) => !p.fromPdf) && (
            <span className="font-nastaliq mr-2 text-sm font-normal text-muted-foreground">
              — نقطے والے صفحے پرانے عکس پر ہیں، انہیں PDF سے دوبارہ درآمد کریں
            </span>
          )}
        </h2>
        {pages.length === 0 ? (
          <p className="font-nastaliq mt-2 text-sm text-muted-foreground">
            ابھی کوئی صفحہ درآمد نہیں ہوا۔ صفحے {arabicDigits(TAJ_FIRST_PAGE)} سے{" "}
            {arabicDigits(TAJ_LAST_PAGE)} تک لائے جا سکتے ہیں۔
          </p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {pages.map(({ page, fromPdf }) => (
              <li key={page}>
                <Link
                  href={`/class-notes/mushaf/taj/${page}`}
                  title={fromPdf ? undefined : "پرانا عکس — PDF سے دوبارہ درآمد کریں"}
                  className={`font-nastaliq inline-block rounded-md border px-3 py-1.5 text-sm hover:bg-accent ${
                    fromPdf ? "" : "border-dashed text-muted-foreground"
                  }`}
                >
                  صفحہ {arabicDigits(page)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The teacher's own photographed page is a different printing, so it
          is not in the list above — but it is still a muṣḥaf page, and this
          is where somebody comes looking for one. */}
      <p className="text-sm" dir="rtl">
        <Link href="/class-notes/mushaf/189" className="font-nastaliq text-primary hover:underline">
          میرا اپنا عکس — ۱۳ سطری، صفحہ ۱۸۹ (سورۂ انعام ۶۸ تا ۷۱)
        </Link>
      </p>

      <p className="text-xs text-muted-foreground" dir="rtl">
        <span className="font-nastaliq">
          صفحے آپ ہی کی PDF سے بنتے ہیں اور کمپنی کے اپنے نجی اسٹوریج میں رہتے ہیں۔ آیات کے ناپ{" "}
          {arabicDigits(measured.length)} صفحوں کے جانچے ہوئے ہیں (بنیاد:
          legeRise/quran-indopak-ayah-coordinates — MIT)؛ جو صفحہ جانچا نہ جا سکا وہ درآمد نہیں ہوتا، اندازے سے نشان
          نہیں لگتا۔ ترجمہ: فتح محمد جالندھری۔
        </span>
      </p>
    </div>
  );
}
