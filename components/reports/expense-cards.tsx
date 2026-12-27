"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type ExpenseEntry = {
  key: string;
  date: string;
  month: number;
  voucherNo: string;
  href: string | null;
  costCentre: string;
  note: string;
  amount: number;
};

export type ExpenseCard = {
  key: string;
  code: string;
  name: string;
  total: number;
  months: number[];
  entries: ExpenseEntry[];
};

export type ExpenseCurrencyGroup = {
  code: string;
  name: string;
  symbol: string;
  total: number;
  months: number[];
  cards: ExpenseCard[];
};

/**
 * Every expense as a card, under the currency it was spent in. A card opens the
 * vouchers behind its figure; a month inside narrows them to that month.
 */
export function ExpenseCards({ groups, thisMonth }: { groups: ExpenseCurrencyGroup[]; thisMonth: number }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [month, setMonth] = useState<number | null>(null);

  const group = groups.find((g) => g.cards.some((c) => c.key === openKey));
  const card = group?.cards.find((c) => c.key === openKey);
  const shown = card?.entries.filter((e) => month === null || e.month === month) ?? [];
  const shownTotal = shown.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const largest = Math.max(...g.cards.map((c) => Math.abs(c.total)));
        return (
          <section key={g.code} className="space-y-3">
            <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 rounded-xl bg-primary px-5 py-4 text-primary-foreground shadow-xs">
              <div>
                <h2 className="text-sm font-medium opacity-80">Total in {g.name}</h2>
                <p className="mt-0.5 text-2xl font-bold tabular-nums">
                  {g.symbol} {formatMoney(g.total)}
                </p>
              </div>
              {thisMonth >= 0 && (
                <div className="text-right">
                  <p className="text-sm font-medium opacity-80">This month ({MONTHS[thisMonth]})</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums">
                    {g.symbol} {formatMoney(g.months[thisMonth])}
                  </p>
                </div>
              )}
            </header>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {g.cards.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    setMonth(null);
                    setOpenKey(c.key);
                  }}
                  className="group flex flex-col rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/50 hover:bg-primary/[0.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{c.name}</span>
                    <ChevronRightIcon
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-2 text-xl font-bold tabular-nums text-foreground">
                    {g.symbol} {formatMoney(c.total)}
                  </span>
                  <span className="mt-3 block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-ledger-dark"
                      style={{ width: `${largest ? Math.max(2, (Math.abs(c.total) / largest) * 100) : 0}%` }}
                    />
                  </span>
                  <span className="mt-2 flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {thisMonth >= 0
                        ? c.months[thisMonth]
                          ? `${MONTHS[thisMonth]}: ${g.symbol} ${formatMoney(c.months[thisMonth])}`
                          : `Nothing in ${MONTHS[thisMonth]}`
                        : ""}
                    </span>
                    <span className="shrink-0">
                      {c.entries.length} {c.entries.length === 1 ? "entry" : "entries"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}

      <Dialog open={Boolean(card)} onOpenChange={(open) => !open && setOpenKey(null)}>
        {card && group && (
          <DialogContent className="flex max-h-[88vh] flex-col gap-4 sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{card.name}</DialogTitle>
              <DialogDescription>
                {card.code} · {group.symbol} {formatMoney(card.total)} in the year
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {card.months.map((v, i) => (
                <button
                  key={MONTHS[i]}
                  type="button"
                  disabled={!card.entries.some((e) => e.month === i)}
                  aria-pressed={month === i}
                  onClick={() => setMonth(month === i ? null : i)}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-45",
                    month === i ? "border-primary bg-primary text-primary-foreground" : "enabled:hover:bg-muted",
                  )}
                >
                  <span className="block text-xs opacity-75">{MONTHS[i]}</span>
                  <span className="block text-sm font-semibold tabular-nums">{v ? formatMoney(v) : "—"}</span>
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-semibold">
                    <th className="text-left">Date and voucher</th>
                    <th className="text-left">Details</th>
                    <th className="text-right">Amount ({group.symbol})</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e.key} className="border-t align-top [&>td]:px-3 [&>td]:py-2">
                      <td className="whitespace-nowrap tabular-nums">
                        <span className="block">{formatDate(e.date)}</span>
                        {e.href ? (
                          <Link href={e.href} className="font-medium text-primary underline-offset-2 hover:underline">
                            {e.voucherNo}
                          </Link>
                        ) : (
                          e.voucherNo
                        )}
                      </td>
                      <td className="break-words">
                        {e.note || "—"}
                        {e.costCentre && <span className="block text-xs text-muted-foreground">{e.costCentre}</span>}
                      </td>
                      <td className="whitespace-nowrap text-right font-medium tabular-nums">{formatMoney(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>{month === null ? "Total" : `Total for ${MONTHS[month]}`}</span>
              <span className="tabular-nums">
                {group.symbol} {formatMoney(shownTotal)}
              </span>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
