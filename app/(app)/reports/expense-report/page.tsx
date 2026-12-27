import { Fragment, Suspense } from "react";

import { cn } from "@/lib/utils";
import { CsvExportButton } from "@/components/reports/csv-export-button";
import { ExpenseCards, type ExpenseEntry } from "@/components/reports/expense-cards";
import { ReportCountryFilter } from "@/components/reports/report-country-filter";
import { ReportNav } from "@/components/reports/report-nav";
import { ReportSelectFilter } from "@/components/reports/report-select-filter";
import { PrintButton } from "@/components/vouchers/print-button";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";
import { createClient } from "@/lib/supabase/server";
import { loadReportCountries } from "@/lib/reports/countries";
import {
  addToMonth,
  monthAmounts,
  ownCurrencyNet,
  yearAmounts,
  type CurrencyAmount,
  type CurrencyMonths,
} from "@/lib/reports/currency-totals";
import { voucherHref } from "@/lib/vouchers/meta";
import { formatAccountCode, formatMoney, formatVoucherNo } from "@/lib/format";
import type { VoucherType } from "@/lib/vouchers/meta";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const UNASSIGNED = "__none__";

function monthIndex(d: string | null | undefined) {
  const m = /^(\d{4})-(\d{2})/.exec(String(d ?? ""));
  return m ? Number(m[2]) - 1 : 0;
}

/** The year's expense lines. Read in pages: one request returns at most 1,000 rows. */
async function loadExpenseLines(
  supabase: Awaited<ReturnType<typeof createClient>>,
  companyId: string,
  from: string,
  to: string,
) {
  const page = (start: number) =>
    supabase
      .schema("reporting")
      .from("v_ledger_entries")
      .select(
        "journal_entry_id, line_no, account_id, account_code, account_name, cost_center_id, voucher_type, voucher_id, voucher_no, description, narration, debit_amount, credit_amount, doc_debit_amount, doc_credit_amount, currency_code, entry_date",
      )
      .eq("company_id", companyId)
      .eq("account_type", "expense")
      .gte("entry_date", from)
      .lte("entry_date", to)
      .order("entry_date", { ascending: false })
      .order("journal_entry_id")
      .order("line_no")
      .range(start, start + 999);

  const all: NonNullable<Awaited<ReturnType<typeof page>>["data"]> = [];
  for (;;) {
    const { data, error } = await page(all.length);
    // Half a year's figures would read as the whole; better to say it failed.
    if (error) throw new Error(`Expense lines could not be read: ${error.message}`);
    all.push(...(data ?? []));
    if ((data ?? []).length < 1000) return all;
  }
}

export default async function ExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; country?: string; cc?: string; cur?: string }>;
}) {
  const currentYear = new Date().getFullYear();
  const { year: yearParam = "", country = "", cc = "", cur = "" } = await searchParams;
  const year = Number(yearParam) || currentYear;
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;

  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  const [
    lines,
    { data: costCenters },
    { data: companyCurrencies },
    countries,
    { data: defaultCcRows },
  ] = await Promise.all([
    loadExpenseLines(supabase, companyId, from, to),
    supabase
      .schema("accounting")
      .from("cost_centers")
      .select("id, name, country, parent_id")
      .eq("company_id", companyId)
      .is("deleted_at", null)
      .order("name"),
    supabase
      .schema("core")
      .from("company_currencies")
      .select("is_base_currency, currencies:currency_id(id, code, name, symbol)")
      .eq("company_id", companyId)
      .eq("is_active", true),
    loadReportCountries(companyId),
    supabase
      .schema("accounting")
      .from("chart_of_accounts")
      .select("id, default_cost_center_id")
      .eq("company_id", companyId)
      .not("default_cost_center_id", "is", null)
      .is("deleted_at", null),
  ]);

  // By default every expense is shown in the currency its voucher was written
  // in, and totals are kept apart per currency. Picking a currency restates the
  // whole report in that one, at its rate as of the year end. Selecting a
  // country picks its currency along with it.
  type RawCurrency = { is_base_currency: boolean; currencies: { id: string; code: string; name: string; symbol: string } | null };
  const currencyList = ((companyCurrencies as unknown as RawCurrency[]) ?? []).filter((c) => c.currencies);
  const baseCurrency = currencyList.find((c) => c.is_base_currency)?.currencies ?? null;
  const currencyOptions = currencyList
    .map((c) => ({ value: c.currencies!.id, label: c.currencies!.code }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const selectedCurrency = cur ? currencyList.find((c) => c.currencies!.id === cur)?.currencies ?? null : null;
  const ownCurrency = !selectedCurrency;
  const baseCode = baseCurrency?.code ?? "";

  // No rate configured leaves the figures in base, and labelled as base, rather
  // than failing the report.
  let factor = 1;
  let restatedCode = baseCode;
  if (selectedCurrency && baseCurrency && selectedCurrency.id !== baseCurrency.id) {
    const { data: rate, error } = await supabase.schema("core").rpc("fn_exchange_rate_to_base", {
      p_company_id: companyId,
      p_currency_id: selectedCurrency.id,
      p_as_of_date: to,
    });
    if (!error && rate) {
      factor = 1 / (rate as number);
      restatedCode = selectedCurrency.code;
    }
  }

  const symbolOf = new Map(currencyList.map((c) => [c.currencies!.code, c.currencies!.symbol || c.currencies!.code]));
  const money = ({ code, value }: CurrencyAmount) => `${symbolOf.get(code) ?? code} ${formatMoney(value)}`.trim();

  // A line with no cost centre still belongs to one when its account names it as
  // its default, so those lines are read as if they carried it.
  const defaultCcByAccount = new Map(
    (defaultCcRows ?? []).map((a) => [a.id as string, a.default_cost_center_id as string]),
  );

  const ccById = new Map(
    (costCenters ?? []).map((c) => [c.id as string, { name: c.name as string, country: (c.country as string) ?? "" }]),
  );
  // Picking a GROUP cost centre means the group and everything under it —
  // postings land on the leaves, so matching the group's own id alone would
  // return nothing.
  const ccScope = new Set<string>();
  if (cc) {
    const childrenOf = new Map<string, string[]>();
    for (const c of costCenters ?? []) {
      const parent = (c.parent_id as string | null) ?? "";
      if (!parent) continue;
      if (!childrenOf.has(parent)) childrenOf.set(parent, []);
      childrenOf.get(parent)!.push(c.id as string);
    }
    const stack = [cc];
    ccScope.add(cc);
    while (stack.length) {
      for (const child of childrenOf.get(stack.pop()!) ?? []) {
        if (ccScope.has(child)) continue;
        ccScope.add(child);
        stack.push(child);
      }
    }
  }
  const costCenterOptions = (costCenters ?? []).map((c) => ({ value: c.id as string, label: c.name as string }));
  const countryName = country ? countries.find((c) => c.code === country)?.name ?? country : "";

  // Aggregations. Expense net = debit − credit (expenses are debit-normal).
  const accountMeta = new Map<string, { code: string; name: string }>();
  const matrix = new Map<string, Map<string, CurrencyMonths>>(); // ccKey → accountId → months per currency
  const ccMonths = new Map<string, CurrencyMonths>(); // ccKey → subtotal months per currency
  const accountMonths = new Map<string, CurrencyMonths>();
  const grandMonths: CurrencyMonths = new Map();
  const entries = new Map<string, ExpenseEntry[]>(); // accountId|currency → the vouchers behind it
  const ccNameOf = new Map<string, string>();
  // Base-currency weight, used only to put the currencies in order: figures in
  // different currencies cannot be ranked as they stand.
  const currencyWeight = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  for (const l of lines) {
    const ccId =
      (l.cost_center_id as string | null) ?? defaultCcByAccount.get(l.account_id as string) ?? null;
    const meta = ccId ? ccById.get(ccId) : undefined;
    if (country && (meta?.country ?? "") !== country) continue;
    if (cc && !(ccId && ccScope.has(ccId))) continue;

    const base = Number(l.debit_amount) - Number(l.credit_amount);
    const net = ownCurrency ? ownCurrencyNet(l, baseCode) : { code: restatedCode, value: base * factor };
    const m = monthIndex(l.entry_date as string);
    const ccKey = ccId ?? UNASSIGNED;
    ccNameOf.set(ccKey, meta?.name ?? "Unassigned");
    const accountId = l.account_id as string;
    accountMeta.set(accountId, {
      code: l.account_code as string,
      name: l.account_name as string,
    });

    if (!matrix.has(ccKey)) matrix.set(ccKey, new Map());
    const accMap = matrix.get(ccKey)!;
    if (!accMap.has(accountId)) accMap.set(accountId, new Map());
    if (!ccMonths.has(ccKey)) ccMonths.set(ccKey, new Map());
    if (!accountMonths.has(accountId)) accountMonths.set(accountId, new Map());
    for (const target of [accMap.get(accountId)!, ccMonths.get(ccKey)!, accountMonths.get(accountId)!, grandMonths]) {
      addToMonth(target, net.code, m, net.value);
    }
    const entryKey = `${accountId}|${net.code}`;
    if (!entries.has(entryKey)) entries.set(entryKey, []);
    entries.get(entryKey)!.push({
      key: `${l.journal_entry_id}-${l.line_no}`,
      date: l.entry_date as string,
      month: m,
      voucherNo: l.voucher_no ? formatVoucherNo(l.voucher_no as string) : "Draft",
      href: l.voucher_no && l.voucher_id ? voucherHref(l.voucher_type as VoucherType, l.voucher_id as string) : null,
      costCentre: meta?.name ?? "",
      note: ((l.description || l.narration) as string | null) ?? "",
      amount: net.value,
    });
    bump(currencyWeight, net.code, Math.abs(base));
  }

  // Largest currency first, in every cell alike.
  const codes = [...currencyWeight.keys()].sort((a, b) => currencyWeight.get(b)! - currencyWeight.get(a)!);
  const grand = yearAmounts(grandMonths, codes);

  // Ordered cost-centre keys: by name, Unassigned last.
  const ccKeys = [...matrix.keys()]
    .filter((k) => yearAmounts(ccMonths.get(k), codes).length > 0)
    .sort((a, b) => {
      if (a === UNASSIGNED) return 1;
      if (b === UNASSIGNED) return -1;
      return (ccNameOf.get(a) ?? "").localeCompare(ccNameOf.get(b) ?? "");
    });

  const nameOf = new Map(currencyList.map((c) => [c.currencies!.code, c.currencies!.name]));
  const groups = grand.map(({ code, value }) => ({
    code,
    name: nameOf.get(code) ?? code,
    symbol: symbolOf.get(code) ?? code,
    total: value,
    months: grandMonths.get(code)!,
    cards: [...accountMonths.entries()]
      .flatMap(([id, months]) =>
        yearAmounts(months, [code]).map((t) => ({
          key: `${id}|${code}`,
          code: formatAccountCode(accountMeta.get(id)!.code),
          name: accountMeta.get(id)!.name,
          total: t.value,
          months: months.get(code)!,
          entries: entries.get(`${id}|${code}`) ?? [],
        })),
      )
      .sort((a, b) => b.total - a.total),
  }));

  // One row per account and currency, so a row never mixes two currencies.
  const rowsOf = (ccKey: string) =>
    [...matrix.get(ccKey)!.entries()]
      .sort(([a], [b]) => accountMeta.get(a)!.code.localeCompare(accountMeta.get(b)!.code))
      .flatMap(([id, months]) =>
        yearAmounts(months, codes).map((total) => ({ id, total, months: months.get(total.code)! })),
      );

  const yearOptions = [0, 1, 2, 3, 4].map((n) => ({ value: String(currentYear - n), label: String(currentYear - n) }));

  const dash = "—";
  const thisMonth = year === currentYear ? new Date().getMonth() : -1;
  const totalCols = 15; // S.No + Account + 12 months + Total

  const exportRows = ccKeys.flatMap((k) =>
    rowsOf(k).map((r, i) => [
      i + 1,
      ccNameOf.get(k) ?? "Unassigned",
      formatAccountCode(accountMeta.get(r.id)!.code),
      accountMeta.get(r.id)!.name,
      r.total.code,
      ...r.months,
      r.total.value,
    ]),
  );
  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <ReportNav className="pb-1.5" />
          <Suspense>
            <ReportSelectFilter
              label="Year"
              param="year"
              allLabel={String(currentYear)}
              options={yearOptions}
              selected={yearParam}
              width="w-32"
            />
          </Suspense>
          <Suspense>
            <ReportCountryFilter countries={countries} selected={country} currencyOptions={currencyOptions} />
          </Suspense>
          <Suspense>
            <ReportSelectFilter
              label="Cost centre"
              param="cc"
              allLabel="All cost centres"
              options={costCenterOptions}
              selected={cc}
            />
          </Suspense>
          <Suspense>
            <ReportSelectFilter
              label="Currency"
              param="cur"
              allLabel="Own currency"
              options={currencyOptions}
              selected={cur}
              width="w-40"
            />
          </Suspense>
        </div>
        <div className="flex items-center gap-2">
          <CsvExportButton
            filename={`expense-report-${year}${ownCurrency ? "" : `-${restatedCode}`}.csv`}
            headers={["S.No", "Cost centre", "Code", "Account", "Currency", ...MONTHS, "Total"]}
            rows={exportRows}
          />
          <PrintButton />
        </div>
      </div>

      <ExpenseCards groups={groups} thisMonth={thisMonth} />

      <div>
        <h2 className="text-base font-semibold">By cost centre</h2>
        <p className="text-sm text-muted-foreground">
          {countryName ? `${countryName}, month` : "Month"} by month for {year}. Scroll inside the table to see every cost centre.
        </p>
      </div>

      {/* Month-wise matrix, grouped by cost centre */}
      <div className="max-h-[72vh] overflow-auto rounded-xl border bg-card shadow-xs">
        <table className="w-full min-w-[1080px] border-collapse text-sm">
          <thead className="sticky top-0 z-20">
            <tr className="bg-primary text-primary-foreground [&>th]:border-r [&>th]:border-primary/40 [&>th]:px-3 [&>th]:py-2.5 [&>th]:text-xs [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide">
              <th className="sticky left-0 z-30 w-12 bg-primary text-right">S.No</th>
              <th className="sticky left-12 z-30 min-w-[240px] bg-primary text-left">Account</th>
              {MONTHS.map((m, i) => (
                <th key={m} className={cn("whitespace-nowrap text-right", i === thisMonth && "bg-white/15")}>
                  {m}
                </th>
              ))}
              <th className="whitespace-nowrap text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {ccKeys.length === 0 && (
              <tr>
                <td colSpan={totalCols} className="py-12 text-center text-muted-foreground">
                  No expenses posted for {year}.
                </td>
              </tr>
            )}
            {ccKeys.map((k) => {
              const secMonths = ccMonths.get(k);
              return (
                <Fragment key={k}>
                  {/* Cost-centre band = subtotal row */}
                  <tr className="bg-ledger-dark font-semibold text-white [&>td]:px-3 [&>td]:py-2">
                    <td colSpan={2} className="sticky left-0 z-10 bg-ledger-dark text-xs uppercase tracking-wide">
                      {ccNameOf.get(k) ?? "Unassigned"}
                    </td>
                    {MONTHS.map((m, i) => (
                      <td key={m} className={cn("text-right align-top font-mono tabular-nums", i === thisMonth && "bg-white/10")}>
                        <Amounts list={monthAmounts(secMonths, i, codes)} money={money} />
                      </td>
                    ))}
                    <td className="text-right align-top font-mono tabular-nums">
                      <Amounts list={yearAmounts(secMonths, codes)} money={money} />
                    </td>
                  </tr>
                  {rowsOf(k).map(({ id, total, months }, ri) => {
                    const rowBg = ri % 2 ? "bg-muted/30" : "bg-card";
                    return (
                      <tr
                        key={`${id}-${total.code}`}
                        className={cn("group/row border-b border-border/50 [&>td]:px-3 [&>td]:py-2", rowBg, "hover:bg-primary/[0.05]")}
                      >
                        <td className={cn("sticky left-0 z-10 w-12 border-r border-border/50 text-right font-mono text-xs tabular-nums text-muted-foreground", rowBg, "group-hover/row:bg-primary/[0.05]")}>
                          {ri + 1}
                        </td>
                        <td className={cn("sticky left-12 z-10 min-w-[240px] border-r border-border/50", rowBg, "group-hover/row:bg-primary/[0.05]")}>
                          <span className="mr-2 font-mono text-xs text-muted-foreground">
                            {formatAccountCode(accountMeta.get(id)!.code)}
                          </span>
                          <span className="font-medium">{accountMeta.get(id)!.name}</span>
                        </td>
                        {months.map((value, i) => (
                          <td key={i} className={cn("whitespace-nowrap text-right font-mono tabular-nums", i === thisMonth && "bg-primary/[0.04]")}>
                            {value ? money({ code: total.code, value }) : dash}
                          </td>
                        ))}
                        <td className="whitespace-nowrap text-right font-mono font-semibold tabular-nums">{money(total)}</td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
            {ccKeys.length > 0 && (
              <tr className="bg-primary font-semibold text-primary-foreground [&>td]:px-3 [&>td]:py-2">
                <td colSpan={2} className="sticky left-0 z-10 bg-primary text-xs uppercase tracking-wide">
                  Grand Total
                </td>
                {MONTHS.map((m, i) => (
                  <td key={m} className={cn("text-right align-top font-mono tabular-nums", i === thisMonth && "bg-white/15")}>
                    <Amounts list={monthAmounts(grandMonths, i, codes)} money={money} />
                  </td>
                ))}
                <td className="text-right align-top font-mono tabular-nums">
                  <Amounts list={grand} money={money} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One line per currency; a dash when there is nothing. */
function Amounts({ list, money }: { list: CurrencyAmount[]; money: (a: CurrencyAmount) => string }) {
  if (list.length === 0) return <>—</>;
  return (
    <>
      {list.map((a) => (
        <div key={a.code} className="whitespace-nowrap">
          {money(a)}
        </div>
      ))}
    </>
  );
}
