import { Fragment, Suspense } from "react";

import Link from "next/link";
import { Building2Icon, CalendarRangeIcon, NotebookPenIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  TABLE_TOTAL_ROW,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CardTable, StatRow, SummaryCard, StatCol } from "@/components/dashboard/summary-card";
import { DashboardLiveRefresh } from "@/components/dashboard/live-refresh";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { formatAccountCode, formatDate, formatMoney, formatVoucherNo } from "@/lib/format";
import {
  EXPENSE_KHI_BANK_ACCOUNT,
  EXPENSE_KHI_EXPENSE_GROUP,
  resolveExpenseKhiAccounts,
} from "@/lib/accounting/expense-khi";
import {
  quarterlyCharge,
  resolveServiceChargeAccounts,
} from "@/lib/assets/service-charges";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";
import { hasPermission } from "@/lib/auth/permissions";
import { isRentOverdue } from "@/lib/rental/overdue";
import { billingMonthStarts, rentDueChunks } from "@/lib/rental/billing-months";
import { ExpenseReport } from "./expense-report";
import { LeaseRenewals } from "./lease-renewals";

// Always render fresh — the dashboard reflects live invoices, rent balances and
// ledger figures, so it must never be served from the route cache (otherwise a
// newly added or deleted invoice only shows after a manual refresh).
export const dynamic = "force-dynamic";

function today() {
  return new Date().toISOString().slice(0, 10);
}

// The rent cards are per country, each in that country's own currency. The
// Balances card is ONE card over every country: a receivable owed from a party
// with no country used to be invisible on both of the cards it replaced, and a
// balance kept in a third currency was added into a country's own total. So the
// panel is not scoped to a country at all, and the card splits its rows by
// country AND currency rather than summing across them.
const BALANCE_PANELS = {
  balances: { kind: "balances", ccCountry: "", rentCountry: "", currency: "", label: "all countries" },
  "rent-uae": { kind: "rent", ccCountry: "AE", rentCountry: "UAE", currency: "AED", label: "UAE" },
  "rent-pk": { kind: "rent", ccCountry: "PK", rentCountry: "PK", currency: "PKR", label: "Pakistan" },
} as const;
type PanelKey = keyof typeof BALANCE_PANELS;

// The two cards this one replaced. An old link still opens the combined panel.
const RETIRED_BALANCE_PANELS: Record<string, PanelKey> = {
  "balances-uae": "balances",
  "balances-pk": "balances",
};

/** Country of a balance row, or "" where the posting belongs to none. */
const BALANCE_COUNTRY_LABEL: Record<string, string> = { AE: "UAE", PK: "Pakistan", "": "Unassigned" };
const BALANCE_COUNTRY_ORDER: Record<string, number> = { AE: 0, PK: 1, "": 2 };

/** One row of the Balances card: a country and a currency together. */
function balanceBucketKey(country: string | null, currency: string) {
  return `${country ?? ""}|${currency}`;
}

// Country codes are inconsistent across the app (cost centres use "AE"/"PK";
// assets/rental use "UAE"/"PK"; a party account's own country can be either).
// Fold every spelling to the two canonical dashboard buckets so a balance lands
// under its country no matter which code was stored.
function normCountry(c: string | null | undefined): "AE" | "PK" | null {
  const u = (c ?? "").trim().toUpperCase();
  if (u === "AE" || u === "UAE") return "AE";
  if (u === "PK" || u === "PAK" || u === "PAKISTAN") return "PK";
  return null;
}

const money = (symbol: string, n: number) => (symbol ? `${symbol} ${formatMoney(n)}` : formatMoney(n));

// A balance with the side it sits on: a net debit reads "Dr", a net credit "Cr".
// A nil balance has no side, so it is shown as the bare figure.
const drCr = (symbol: string, net: number) =>
  Math.abs(net) < 0.005 ? money(symbol, 0) : `${money(symbol, Math.abs(net))} ${net > 0 ? "Dr" : "Cr"}`;

// The "Balances" cards read as operating balances, so they exclude Cash & Bank,
// Fixed Asset and Tenant accounts, and also Equity, Revenue (income) and Expense
// account types — leaving asset/liability postings. Flags and account_type come
// from reporting.v_ledger_entries.
const NON_BALANCE_TYPES = new Set(["equity", "income", "expense"]);
function isExcludedFromBalances(r: {
  account_type?: string | null;
  is_cash?: boolean | null;
  is_bank?: boolean | null;
  is_tenant_account?: boolean | null;
  is_fixed_asset_account?: boolean | null;
}) {
  if (r.account_type && NON_BALANCE_TYPES.has(r.account_type)) return true;
  return Boolean(r.is_cash || r.is_bank || r.is_tenant_account || r.is_fixed_asset_account);
}

// Ledger accounts that are fixed assets, so the "Balances" cards can leave them
// out. Catches an account linked to a registered asset (linked_asset_id) AND any
// account sitting under a "Fixed Asset(s)" group in the chart-of-accounts tree —
// which covers fixed-asset accounts (e.g. a Van) that were created by hand and
// never linked to an asset record.
function computeFixedAssetAccountIds(
  rows: { id: string; parent_id?: string | null; account_name?: string | null; linked_asset_id?: string | null }[],
): Set<string> {
  const byId = new Map(rows.map((a) => [a.id, a]));
  const isFixedName = (n?: string | null) => /fixed[\s_-]*assets?/i.test(n ?? "");
  const underFixed = (id: string) => {
    let cur = byId.get(id);
    let guard = 0;
    while (cur && guard++ < 64) {
      if (isFixedName(cur.account_name)) return true;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return false;
  };
  return new Set(rows.filter((a) => a.linked_asset_id || underFixed(a.id)).map((a) => a.id));
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** The ledger columns the Balances card and its drill-down read. */
const BALANCE_LEDGER_COLUMNS =
  "account_id, account_code, account_name, cost_center_country, account_type, currency_code, " +
  "doc_debit_amount, doc_credit_amount, is_cash, is_bank, is_tenant_account, is_fixed_asset_account";

/**
 * Every posted ledger line for the company, in pages.
 *
 * The Balances card covers all countries, so this is no longer narrowed to the
 * two the dashboard knows about — a receivable owed by a party with no country
 * belongs on it too. Unnarrowed, the fetch would eventually run into the API's
 * own row cap and the card would quietly start reading low, so it pages until a
 * short page comes back rather than trusting one request to return everything.
 *
 * The columns the drill-down needs ride along here, so clicking the card
 * reuses this fetch instead of scanning the ledger a second time.
 */
const LEDGER_PAGE = 1000;
async function loadLedgerForBalances(supabase: Supa, companyId: string) {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += LEDGER_PAGE) {
    const { data, error } = await supabase
      .schema("reporting")
      .from("v_ledger_entries")
      .select(BALANCE_LEDGER_COLUMNS)
      .eq("company_id", companyId)
      .order("journal_entry_id", { ascending: true })
      .order("line_no", { ascending: true })
      .range(from, from + LEDGER_PAGE - 1);
    if (error || !data) break;
    all.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < LEDGER_PAGE) break;
  }
  return all;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    panel?: string;
    from?: string;
    to?: string;
    tenant?: string;
    property?: string;
    history?: string;
  }>;
}) {
  const { panel = "", from = "", to = "", tenant = "", property = "", history = "" } = await searchParams;
  // The Rent Balance sheet answers "what is still owed", so a month that has
  // gone by fully settled has no business on it. Those rows move to a History
  // view behind this flag rather than being lost.
  const showHistory = history === "1";
  const dateFrom = from || null;
  const dateTo = to || null;
  // Rent Balance can be narrowed to one tenant and/or one property, so opening
  // a card can answer "what does THIS tenant still owe on THIS property".
  const tenantFilter = tenant || null;
  const propertyFilter = property || null;
  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  // Party accounts carry their own country (chart_of_accounts.country). Used to
  // attribute ledger lines with no cost centre to a country bucket — read from
  // the base table so this never depends on a view column being present.
  const { data: coaCountries } = await supabase
    .schema("accounting")
    .from("chart_of_accounts")
    .select("id, country, parent_id, account_name, linked_asset_id")
    .eq("company_id", companyId);
  const coaCountryById = new Map<string, string | null>(
    (coaCountries ?? []).map((a) => [a.id as string, (a.country as string | null) ?? null]),
  );
  const fixedAssetAccountIds = computeFixedAssetAccountIds(coaCountries ?? []);
  // The Expense KHI float is a named cash box: money lands in UZMA MEEZAN BANK
  // and is spent under the KHI EXPENSE group. Resolved by name so the card
  // follows those two wherever they sit in the chart, and so renaming either
  // one is the only thing needed to point the card somewhere else.
  const { bankId: floatBankId, expenseIds: floatExpenseIds } = resolveExpenseKhiAccounts(coaCountries ?? []);

  const [
    ledgerRows,
    { data: rentRows },
    { data: cashBankAccounts },
    { data: cashBankLedger },
    { data: currencies },
    { count: rentalPropertyCount },
    { data: expenseLedger },
    { data: baseCurrencyRow },
    { data: floatBankLedger },
    { data: floatExpenseLedger },
  ] = await Promise.all([
    loadLedgerForBalances(supabase, companyId),
    supabase
      .schema("reporting")
      .from("v_rental_income")
      .select("invoice_id, country, amount, outstanding_balance, net_amount, net_outstanding, due_date, exchange_rate, currency_code")
      .eq("company_id", companyId)
      .in("country", ["UAE", "PK"]),
    supabase
      .schema("accounting")
      .from("chart_of_accounts")
      .select("id, account_code, account_name, currency_id, is_cash, is_bank")
      .eq("company_id", companyId)
      .is("deleted_at", null)
      .or("is_cash.eq.true,is_bank.eq.true")
      .order("account_code"),
    supabase
      .schema("reporting")
      .from("v_ledger_entries")
      .select("account_id, doc_debit_amount, doc_credit_amount, is_cash, is_bank")
      .eq("company_id", companyId)
      .or("is_cash.eq.true,is_bank.eq.true"),
    supabase.schema("core").from("currencies").select("id, code, symbol"),
    supabase
      .schema("assets")
      .from("assets")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("is_rental", true)
      .is("deleted_at", null),
    supabase
      .schema("reporting")
      .from("v_ledger_entries")
      .select("account_id, voucher_type, debit_amount, credit_amount, doc_debit_amount, doc_credit_amount, currency_code")
      .eq("company_id", companyId)
      .eq("account_type", "expense")
      .gte("entry_date", `${new Date().getFullYear()}-01-01`)
      .lte("entry_date", `${new Date().getFullYear()}-12-31`),
    supabase
      .schema("core")
      .from("company_currencies")
      .select("currencies:currency_id(symbol, code)")
      .eq("company_id", companyId)
      .eq("is_base_currency", true)
      .maybeSingle(),
    // Not year-scoped: a float carries forward, so the balance left to spend is
    // every rupee ever put in less every rupee ever spent. The month's own
    // figures are cut from the same rows.
    floatBankId
      ? supabase
          .schema("reporting")
          .from("v_ledger_entries")
          .select("entry_date, doc_debit_amount, currency_code")
          .eq("company_id", companyId)
          .eq("account_id", floatBankId)
      : Promise.resolve({ data: [] }),
    floatExpenseIds.size
      ? supabase
          .schema("reporting")
          .from("v_ledger_entries")
          .select("entry_date, doc_debit_amount, doc_credit_amount, currency_code")
          .eq("company_id", companyId)
          .in("account_id", [...floatExpenseIds])
      : Promise.resolve({ data: [] }),
  ]);

  // Total expenses (base currency) for the current calendar year — dashboard KPI.
  const expenseTotal = (expenseLedger ?? []).reduce(
    (s, r) => s + Number(r.debit_amount) - Number(r.credit_amount),
    0,
  );

  // The Expense KHI float, read off the two accounts it actually lives in:
  // money INTO UZMA MEEZAAN BANK is what was received to spend, and the net of
  // the KHI EXPENSE group is what has been spent out of it. Every voucher type
  // counts on both sides — the money is gone whether an Expense Voucher or a
  // Payment Voucher recorded it.
  //
  // Document amounts throughout. A float is a cash box, not a valuation:
  // rupees taken in to spend in Karachi stay rupees, and converting them to the
  // base currency made the card read "SR 396" for what is really Rs 396.
  //
  // The card reads THIS MONTH — what came in and what went out since the 1st —
  // while the balance stays cumulative, because money received in August is
  // still in the box in September.
  const thisMonth = new Date().toISOString().slice(0, 7);
  const inThisMonth = (d: unknown) => String(d ?? "").slice(0, 7) === thisMonth;
  const bankIn = (r: { doc_debit_amount: unknown }) => Number(r.doc_debit_amount);
  const spendOf = (r: { doc_debit_amount: unknown; doc_credit_amount: unknown }) =>
    Number(r.doc_debit_amount) - Number(r.doc_credit_amount);

  const bankRows = floatBankLedger ?? [];
  const spendRows = floatExpenseLedger ?? [];
  const floatReceived = bankRows.filter((r) => inThisMonth(r.entry_date)).reduce((s, r) => s + bankIn(r), 0);
  const floatSpent = spendRows.filter((r) => inThisMonth(r.entry_date)).reduce((s, r) => s + spendOf(r), 0);
  const floatBalance =
    bankRows.reduce((s, r) => s + bankIn(r), 0) - spendRows.reduce((s, r) => s + spendOf(r), 0);
  // The currency the box is kept in, taken from the entries themselves rather
  // than assumed — and never the base currency, which is a different question.
  const floatCurrency =
    ((bankRows[0]?.currency_code as string | null) ?? (spendRows[0]?.currency_code as string | null)) || "";
  const monthLabel = new Date().toLocaleDateString(undefined, { month: "short", year: "numeric" });
  // Named accounts can be renamed or deleted; when that happens the card names
  // the one it could not find rather than quietly reading zero.
  const floatMissing = [
    !floatBankId ? EXPENSE_KHI_BANK_ACCOUNT : null,
    floatExpenseIds.size === 0 ? `${EXPENSE_KHI_EXPENSE_GROUP} group` : null,
  ].filter(Boolean);

  // The same year split by GROUP HEAD, each in the currency it was spent in. A
  // base-currency total alone hides that (say) SR 10,014 is really PKR 286,400
  // plus AED 6,171 — two different heads in two different currencies. A head
  // that spent in more than one currency gets a line per currency; the base
  // total is only used to order the lines, and stays on the card's footer.
  const coaHeadById = new Map(
    (coaCountries ?? []).map((a) => [a.id as string, a as { parent_id: string | null; account_name: string | null }]),
  );
  const expenseByHead = new Map<string, { head: string; code: string; doc: number; base: number }>();
  for (const r of expenseLedger ?? []) {
    const account = coaHeadById.get(r.account_id as string);
    const parent = account?.parent_id ? coaHeadById.get(account.parent_id) : undefined;
    const head = (parent?.account_name ?? account?.account_name ?? "Expenses") as string;
    const code = (r.currency_code as string | null) ?? "";
    const key = `${head}|${code}`;
    const row = expenseByHead.get(key) ?? { head, code, doc: 0, base: 0 };
    row.doc += Number(r.doc_debit_amount) - Number(r.doc_credit_amount);
    row.base += Number(r.debit_amount) - Number(r.credit_amount);
    expenseByHead.set(key, row);
  }
  const expenseHeads = [...expenseByHead.values()]
    .filter((r) => Math.abs(r.doc) >= 0.005)
    .sort((a, b) => b.base - a.base);
  const baseCurrency = (baseCurrencyRow as unknown as { currencies: { symbol: string; code: string } | null } | null)
    ?.currencies;
  const baseSymbol = baseCurrency?.symbol ?? baseCurrency?.code ?? "";

  const symbolByCode = new Map((currencies ?? []).map((c) => [c.code as string, c.symbol as string]));
  const symbolById = new Map((currencies ?? []).map((c) => [c.id as string, c.symbol as string]));
  const sym = (code: string) => symbolByCode.get(code) ?? code;
  const symById = (id: string | null) => (id ? symbolById.get(id) ?? "" : "");

  // Cash & Bank accounts, each with its posted balance in its own currency.
  const bankBalById = new Map<string, number>();
  for (const r of cashBankLedger ?? []) {
    const k = r.account_id as string;
    bankBalById.set(k, (bankBalById.get(k) ?? 0) + Number(r.doc_debit_amount) - Number(r.doc_credit_amount));
  }
  const bankAccounts = (cashBankAccounts ?? []).map((a) => ({
    id: a.id as string,
    code: a.account_code as string,
    name: a.account_name as string,
    symbol: symById(a.currency_id as string | null),
    balance: bankBalById.get(a.id as string) ?? 0,
    isBank: Boolean(a.is_bank),
  }));
  // Split cash and bank so each has its own dashboard card.
  const bankOnly = bankAccounts.filter((a) => a.isBank);
  const cashOnly = bankAccounts.filter((a) => !a.isBank);

  // Ledger balances in each country's own currency (document amounts). The
  // balance cards reflect operating balances only, so Cash & Bank, Fixed Asset
  // and Tenant accounts are excluded from the totals (and the drill-down below).
  // Net each account first (debits − credits), then place it on ONE side by its
  // balance: an account with a net debit balance adds to Debit, a net credit
  // balance to Credit. (Summing gross movements instead would split a single
  // account's own debits and credits across both columns — e.g. an account with
  // a 223k debit and a 51k credit would show as 223k Dr / 51k Cr rather than its
  // 172k Dr balance.)
  // Keyed by country AND currency: a dollar loan under Pakistan is its own row,
  // never ten thousand added into a rupee total, and a balance belonging to no
  // country lands under "Unassigned" rather than being dropped.
  const netByBucketAccount = new Map<string, Map<string, number>>();
  for (const r of ledgerRows ?? []) {
    if (isExcludedFromBalances(r) || fixedAssetAccountIds.has(r.account_id as string)) continue;
    // Attribute by cost centre, falling back to the account's own country so a
    // party account (e.g. a supplier opening balance) booked without a cost
    // centre still lands under its country. Codes are normalised (AE/UAE → AE).
    const country = normCountry(
      (r.cost_center_country as string | null) ?? coaCountryById.get(r.account_id as string),
    );
    const bucket = balanceBucketKey(country, (r.currency_code as string | null) ?? "");
    const m = netByBucketAccount.get(bucket) ?? new Map<string, number>();
    const k = r.account_id as string;
    m.set(k, (m.get(k) ?? 0) + Number(r.doc_debit_amount) - Number(r.doc_credit_amount));
    netByBucketAccount.set(bucket, m);
  }
  // Net each account first, then place it on ONE side by its balance: an
  // account with a net debit balance adds to Debit, a net credit balance to
  // Credit. (Summing gross movements instead would split a single account's
  // own debits and credits across both columns.)
  const balanceRows = [...netByBucketAccount.entries()]
    .map(([bucket, byAccount]) => {
      let debit = 0;
      let credit = 0;
      for (const net of byAccount.values()) {
        if (net >= 0) debit += net;
        else credit += -net;
      }
      const [country, currency] = bucket.split("|");
      return { country, currency, debit, credit, accounts: byAccount.size };
    })
    .filter((b) => b.debit >= 0.005 || b.credit >= 0.005)
    .sort((a, b) => BALANCE_COUNTRY_ORDER[a.country] - BALANCE_COUNTRY_ORDER[b.country] || a.currency.localeCompare(b.currency));
  const balanceAccountCount = balanceRows.reduce((n, b) => n + b.accounts, 0);

  // Rent figures in each country's own currency (document amounts), NET of the
  // agent/commission share — the owner's rent, not the gross billed to the
  // tenant. (v_rental_income.net_amount = amount − agent_share; net_outstanding
  // is that net reduced pro-rata as the tenant pays.)
  const rentByCountry: Record<
    string,
    { billed: number; outstanding: number; overdue: number; due: number; upcoming: number }
  > = {
    UAE: { billed: 0, outstanding: 0, overdue: 0, due: 0, upcoming: 0 },
    PK: { billed: 0, outstanding: 0, overdue: 0, due: 0, upcoming: 0 },
  };
  const now = today();

  // A combined UAE voucher is one invoice for a multi-month period with a single
  // (period-end) due date. Left whole it would sit entirely in "upcoming", so the
  // card's Due never reflects the current month. Expand each combined invoice into
  // monthly slices (like the Rent Balance detail) so each month buckets correctly.
  const round2card = (n: number) => Math.round(n * 100) / 100;
  const uaeRentInvoiceIds = [
    ...new Set(
      (rentRows ?? [])
        .filter((r) => r.country === "UAE" && r.invoice_id)
        .map((r) => r.invoice_id as string),
    ),
  ];
  const { data: cardInvMeta } = uaeRentInvoiceIds.length
    ? await supabase
        .schema("rental")
        .from("uae_rent_invoices")
        .select("id, lease_id, schedule_id")
        .in("id", uaeRentInvoiceIds)
    : { data: [] };
  type CardMeta = { id: string; lease_id: string; schedule_id: string | null };
  const cardMetaById = new Map(((cardInvMeta as CardMeta[]) ?? []).map((m) => [m.id, m]));

  // Resolve each combined invoice to its voucher's properties (leases), with each
  // property's own rent, period, type and payment terms — so the card buckets
  // every property's due by ITS terms (one voucher can mix Advance and Monthly).
  const cardFirstLeaseIds = [...new Set(((cardInvMeta as CardMeta[]) ?? []).map((m) => m.lease_id).filter(Boolean))];
  const { data: cardFirstLeases } = cardFirstLeaseIds.length
    ? await supabase.schema("rental").from("uae_leases").select("id, document_no").in("id", cardFirstLeaseIds)
    : { data: [] };
  const cardDocByFirstLease = new Map(
    ((cardFirstLeases as { id: string; document_no: string | null }[]) ?? []).map((l) => [l.id, l.document_no]),
  );
  const cardDocNos = [...new Set([...cardDocByFirstLease.values()].filter((d): d is string => Boolean(d)))];
  type CardLease = {
    id: string;
    document_no: string | null;
    asset_id: string | null;
    rental_amount: number;
    lease_start: string;
    lease_end: string;
    lease_type: string | null;
  };
  const { data: cardVoucherLeases } = cardDocNos.length
    ? await supabase
        .schema("rental")
        .from("uae_leases")
        .select("id, document_no, asset_id, rental_amount, lease_start, lease_end, lease_type")
        .in("document_no", cardDocNos)
        .is("deleted_at", null)
        .order("created_at")
    : { data: [] };
  // Keep one lease per property per voucher (newest) so a stray duplicate never
  // double-counts.
  const cardLeasesByDoc = new Map<string, Map<string, CardLease>>();
  for (const l of (cardVoucherLeases as CardLease[]) ?? []) {
    const doc = l.document_no as string;
    const byAsset = cardLeasesByDoc.get(doc) ?? new Map<string, CardLease>();
    if (l.asset_id) byAsset.set(l.asset_id, l);
    cardLeasesByDoc.set(doc, byAsset);
  }
  const cardLeaseIds = ((cardVoucherLeases as CardLease[]) ?? []).map((l) => l.id);
  const { data: cardTermRows } = cardLeaseIds.length
    ? await supabase.schema("rental").from("uae_leases").select("id, payment_terms").in("id", cardLeaseIds)
    : { data: [] };
  const cardTermsByLease = new Map(
    ((cardTermRows as { id: string; payment_terms: string | null }[]) ?? []).map((t) => [t.id, t.payment_terms]),
  );
  const { data: cardExpRows } = cardLeaseIds.length
    ? await supabase.schema("rental").from("lease_expenses").select("lease_id, amount").in("lease_id", cardLeaseIds)
    : { data: [] };
  const cardExpByLease = new Map<string, number>();
  for (const e of (cardExpRows as { lease_id: string; amount: number }[]) ?? []) {
    cardExpByLease.set(e.lease_id, (cardExpByLease.get(e.lease_id) ?? 0) + Number(e.amount));
  }

  for (const r of rentRows ?? []) {
    const g = rentByCountry[r.country as string];
    if (!g) continue;
    const netAmount = Number(r.net_amount);
    const netOutstanding = Number(r.net_outstanding);
    g.billed += netAmount;
    g.outstanding += netOutstanding;

    // Slices carry the due date the bucketing keys off. A combined voucher is
    // expanded per property × per instalment (each by its own terms); everything
    // else is a single slice on the invoice's own due date.
    const meta = r.country === "UAE" && r.invoice_id ? cardMetaById.get(r.invoice_id as string) : null;
    const doc = meta && !meta.schedule_id ? cardDocByFirstLease.get(meta.lease_id) : null;
    const vLeases = doc ? [...(cardLeasesByDoc.get(doc)?.values() ?? [])] : [];
    type Slice = { dueDate: string; out: number };
    let slices: Slice[];
    if (meta && !meta.schedule_id && vLeases.length) {
      // Preserve the invoice's paid proportion across the split slices.
      const paidRatio = netAmount > 0 ? netOutstanding / netAmount : 1;
      slices = [];
      for (const lease of vLeases) {
        const months = billingMonthStarts(lease.lease_start, lease.lease_end);
        const nn = months.length || 1;
        const isHh = lease.lease_type === "hh";
        const mRent = Number(lease.rental_amount) || 0;
        const mShare = round2card(mRent * (isHh ? 0.1 : 0.05));
        const fExp = cardExpByLease.get(lease.id) ?? 0;
        const terms = cardTermsByLease.get(lease.id) ?? "monthly";
        for (const ch of rentDueChunks(months, terms)) {
          const net = round2card(mRent * ch.count - mShare * ch.count - (fExp * ch.count) / nn);
          slices.push({ dueDate: ch.dueMonth, out: round2card(net * paidRatio) });
        }
      }
    } else {
      // Schedule-based invoice, or a combined one with no resolvable leases:
      // bucket the whole outstanding on the invoice's own due date.
      slices = [{ dueDate: String(r.due_date ?? "").slice(0, 10), out: netOutstanding }];
    }

    // Bucket each slice by due MONTH: overdue once the due month has fully passed;
    // "Due" during its due month; a due month not yet started is upcoming (still
    // part of the outstanding balance, but not yet due).
    for (const s of slices) {
      if (isRentOverdue(s.dueDate, now)) g.overdue += s.out;
      else if (s.dueDate && s.dueDate.slice(0, 7) <= now.slice(0, 7)) g.due += s.out;
      else g.upcoming += s.out;
    }
  }
  const rentReceipts = (c: string) => rentByCountry[c].billed - rentByCountry[c].outstanding;

  // Rent paid ahead of the bills — on the tenant's account, nowhere on the
  // Rent Balance until there is a bill to set it against.
  const tenantAccounts = new Map<string, string>();
  for (const r of rentRows ?? []) {
    const id = (r as { tenant_account_id?: string | null }).tenant_account_id;
    if (id) tenantAccounts.set(id, String((r as { country?: string }).country ?? ""));
  }
  const onAccount = await loadOnAccountRent(companyId, tenantAccounts);

  // Dubai's upkeep charge, read the way the Service Charges report reads it:
  // the master says what a quarter costs, and the provision says what is still
  // owed on what has been charged.
  const { data: dubaiAssets } = await supabase
    .schema("assets")
    .from("assets")
    .select("id, area_sqft, service_charges_rate, service_charges_paid_to")
    .eq("company_id", companyId)
    .eq("country", "AE")
    .is("deleted_at", null);
  const serviceCharge = (() => {
    const rows = (dubaiAssets ?? []) as {
      area_sqft: number | null;
      service_charges_rate: number | null;
      service_charges_paid_to: string | null;
    }[];
    const quarter = rows.reduce(
      (sum, a) => sum + quarterlyCharge(Number(a.area_sqft ?? 0), Number(a.service_charges_rate ?? 0)),
      0,
    );
    const { provisionId } = resolveServiceChargeAccounts(
      (coaCountries ?? []) as { id: string; account_name: string | null }[],
    );
    // Owed is the provision's own balance: raised by a credit, paid down by a
    // debit. Read from the ledger the page already has rather than fetched again.
    const owed = provisionId
      ? round2card(
          (ledgerRows ?? []).reduce(
            (sum, r) =>
              r.account_id === provisionId
                ? sum + Number(r.doc_credit_amount) - Number(r.doc_debit_amount)
                : sum,
            0,
          ),
        )
      : 0;
    // The furthest any property is settled to — what the card says it is paid to.
    const paidTo = rows
      .map((a) => a.service_charges_paid_to)
      .filter((d): d is string => !!d)
      .sort()
      .at(-1) ?? null;
    return { count: rows.length, quarter: round2card(quarter), annual: round2card(quarter * 4), owed, paidTo };
  })();

  const isBank = panel === "bank";
  const isCash = panel === "cash";
  const isExpense = panel === "expense-khi";
  const selected = (
    panel in BALANCE_PANELS ? panel : (RETIRED_BALANCE_PANELS[panel] ?? "")
  ) as PanelKey | "";
  // A Rent Balance is cumulative, so its drill-down opens with NO start date —
  // every invoice from the beginning up to the end of the current month. It used
  // to start at the first of the current month, which hid the earlier months
  // still carrying an unpaid balance (an August invoice never showed in
  // September). The end still defaults to this month, so the panel reads as the
  // balance as at month end; either box can be set to narrow it.
  const isRentPanel = selected === "rent-uae" || selected === "rent-pk";
  const monthLastDay = new Date(Number(now.slice(0, 4)), Number(now.slice(5, 7)), 0).getDate();
  const monthEnd = `${now.slice(0, 7)}-${String(monthLastDay).padStart(2, "0")}`;
  const rangeFrom = dateFrom;
  const rangeTo = isRentPanel ? dateTo ?? monthEnd : dateTo;

  function cardHref(key: PanelKey | "bank" | "cash" | "expense-khi") {
    return panel === key ? "/dashboard" : `/dashboard?panel=${key}`;
  }

  const aed = sym("AED");
  const pkr = sym("PKR");

  // Each dashboard card is gated by the permission for what it reveals, so a
  // limited role (e.g. an Accountant with no rental access) doesn't see cards it
  // isn't allowed into. Admins have every permission.
  const [canReports, canRentalUae, canRentalPk, canExpenseVouchers, canClassNotes] = await Promise.all([
    hasPermission("reports", "view"),
    hasPermission("uae_rent_invoice", "view"),
    hasPermission("pk_rent_invoice", "view"),
    hasPermission("expense_voucher", "view"),
    hasPermission("class_notes", "view"),
  ]);

  // An assistant's dashboard. Someone whose role only reaches expense vouchers
  // has nothing to read on the country, rent, bank or cash cards, so the page
  // becomes exactly what their job is: the Expense KHI card with its report
  // already open beneath it — no card to hunt for and nothing to click.
  const expenseOnly = canExpenseVouchers && !canReports && !canRentalUae && !canRentalPk;

  return (
    <div className="space-y-6">
      <DashboardLiveRefresh />
      {canClassNotes && (
        <div className="flex justify-end">
          <Button asChild>
            <Link href="/class-notes">
              <NotebookPenIcon /> Class shuru karein
            </Link>
          </Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {canReports && (
        <SummaryCard
          title="Balances"
          href={cardHref("balances")}
          active={selected === "balances"}
          className="sm:col-span-2"
          footer={
            <div className="text-center text-xs font-medium text-muted-foreground">
              {`${balanceAccountCount} account${balanceAccountCount === 1 ? "" : "s"} — click for receivables & payables`}
            </div>
          }
        >
          {balanceRows.length > 0 ? (
            <CardTable
              columns={["Country", "Debit", "Credit"]}
              rows={balanceRows.map((b) => ({
                key: `${b.country}-${b.currency}`,
                cells: [
                  <>
                    {BALANCE_COUNTRY_LABEL[b.country] ?? b.country}
                    <span className="ml-1 font-mono text-[11px]">{sym(b.currency) || b.currency}</span>
                  </>,
                  b.debit >= 0.005 ? money("", b.debit) : <span className="text-muted-foreground">—</span>,
                  b.credit >= 0.005 ? money("", b.credit) : <span className="text-muted-foreground">—</span>,
                ],
              }))}
            />
          ) : (
            <div className="py-1 text-sm text-muted-foreground">No receivables or payables yet.</div>
          )}
        </SummaryCard>
        )}

        {canRentalUae && (
        <SummaryCard
          title="Rent Balance UAE"
          href={cardHref("rent-uae")}
          active={selected === "rent-uae"}
          footer={
            <div className="flex items-center justify-between">
              <StatCol value={money(aed, rentReceipts("UAE"))} label="Receipts" />
              <div className="text-right">
                {onAccount.UAE > 0 && (
                  <div className="text-xs tabular-nums text-muted-foreground">
                    Paid ahead: {money(aed, onAccount.UAE)}
                  </div>
                )}
                <div className="text-sm font-bold tabular-nums">
                  Balance: {money(aed, rentByCountry.UAE.outstanding - onAccount.UAE)}
                </div>
              </div>
            </div>
          }
        >
          <StatRow>
            <StatCol
              value={money("", rentByCountry.UAE.overdue)}
              label="Overdue"
              tone={rentByCountry.UAE.overdue > 0 ? "destructive" : undefined}
            />
            <StatCol value={money("", rentByCountry.UAE.due)} label="Due" align="center" />
            <StatCol value={money("", rentByCountry.UAE.overdue + rentByCountry.UAE.due)} label="Total" align="right" />
          </StatRow>
        </SummaryCard>
        )}

        {canRentalPk && (
        <SummaryCard
          title="Rent Balance PK"
          href={cardHref("rent-pk")}
          active={selected === "rent-pk"}
          footer={
            <div className="flex items-center justify-between">
              <StatCol value={money(pkr, rentReceipts("PK"))} label="Receipts" />
              <div className="text-right">
                {onAccount.PK > 0 && (
                  <div className="text-xs tabular-nums text-muted-foreground">
                    Paid ahead: {money(pkr, onAccount.PK)}
                  </div>
                )}
                <div className="text-sm font-bold tabular-nums">
                  Balance: {money(pkr, rentByCountry.PK.outstanding - onAccount.PK)}
                </div>
              </div>
            </div>
          }
        >
          <StatRow>
            <StatCol
              value={money("", rentByCountry.PK.overdue)}
              label="Overdue"
              tone={rentByCountry.PK.overdue > 0 ? "destructive" : undefined}
            />
            <StatCol value={money("", rentByCountry.PK.due)} label="Due" align="center" />
            <StatCol value={money("", rentByCountry.PK.overdue + rentByCountry.PK.due)} label="Total" align="right" />
          </StatRow>
        </SummaryCard>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {canReports && (
        <SummaryCard
          title="Bank"
          href={cardHref("bank")}
          active={isBank}
          footer={
            <div className="text-center text-xs font-medium text-muted-foreground">
              {bankOnly.length} bank account{bankOnly.length === 1 ? "" : "s"} — click for detail
            </div>
          }
        >
          {bankOnly.length > 0 ? (
            <CardTable
              columns={["Account", "Balance"]}
              rows={bankOnly.map((a) => ({ key: a.code, cells: [a.name, drCr(a.symbol, a.balance)] }))}
            />
          ) : (
            <div className="py-1 text-sm text-muted-foreground">No bank accounts yet.</div>
          )}
        </SummaryCard>
        )}

        {canReports && (
        <SummaryCard
          title="Cash"
          href={cardHref("cash")}
          active={isCash}
          footer={
            <div className="text-center text-xs font-medium text-muted-foreground">
              {cashOnly.length} cash account{cashOnly.length === 1 ? "" : "s"} — click for detail
            </div>
          }
        >
          {cashOnly.length > 0 ? (
            <CardTable
              columns={["Account", "Balance"]}
              rows={cashOnly.map((a) => ({ key: a.code, cells: [a.name, drCr(a.symbol, a.balance)] }))}
            />
          ) : (
            <div className="py-1 text-sm text-muted-foreground">No cash accounts yet.</div>
          )}
        </SummaryCard>
        )}

        {canReports && serviceCharge.count > 0 && (
        <SummaryCard
          title="Service Charges"
          href="/reports/service-charges"
          footer={
            <div className="text-center text-xs font-medium text-muted-foreground">
              {serviceCharge.paidTo
                ? `${serviceCharge.count} properties — paid to ${formatDate(serviceCharge.paidTo)}`
                : `${serviceCharge.count} propert${serviceCharge.count === 1 ? "y" : "ies"} — click for detail`}
            </div>
          }
        >
          <CardTable
            columns={["Dubai", "AED"]}
            rows={[
              { key: "quarter", cells: ["Per quarter", money(aed, serviceCharge.quarter)] },
              { key: "annual", cells: ["Per year", money(aed, serviceCharge.annual)] },
              {
                key: "owed",
                cells: [
                  "Owed",
                  serviceCharge.owed >= 0.005 ? (
                    <span className="text-destructive">{money(aed, serviceCharge.owed)}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  ),
                ],
              },
            ]}
          />
        </SummaryCard>
        )}

        {canReports && (
        <SummaryCard
          title="Rental Reports"
          footer={
            <div className="text-center text-xs font-medium text-muted-foreground">
              Property &amp; rent analysis
            </div>
          }
        >
          <div className="divide-y divide-border/60 border-t border-border/60">
            <Link
              href="/reports/property-report"
              className="flex items-center justify-between gap-2 py-1.5 transition-colors hover:bg-muted/60"
            >
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Building2Icon className="size-4 text-ledger-dark" /> Rental Property Report
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {(rentalPropertyCount ?? 0).toLocaleString()}
              </span>
            </Link>
            <Link
              href="/reports/rent-report"
              className="flex items-center justify-between gap-2 py-1.5 transition-colors hover:bg-muted/60"
            >
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <CalendarRangeIcon className="size-4 text-ledger-dark" /> Rent Report
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">monthly</span>
            </Link>
          </div>
        </SummaryCard>
        )}

        {canReports && (
        <SummaryCard
          title={`Expenses (${new Date().getFullYear()})`}
          href="/reports/expense-report"
          footer={
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-medium text-muted-foreground">Cost centre · account · month</span>
              <span className="shrink-0 text-sm font-bold tabular-nums">
                {`${baseSymbol ? baseSymbol + " " : ""}${formatMoney(expenseTotal)}`}
              </span>
            </div>
          }
        >
          {expenseHeads.length > 0 ? (
            <CardTable
              dense
              columns={["Head", "Amount"]}
              rows={expenseHeads.map((r) => ({
                key: `${r.head}-${r.code}`,
                cells: [
                  r.head,
                  `${symbolByCode.get(r.code) ?? r.code}${symbolByCode.get(r.code) || r.code ? " " : ""}${formatMoney(r.doc)}`,
                ],
              }))}
            />
          ) : (
            <div className="py-1 text-sm text-muted-foreground">No expenses this year.</div>
          )}
        </SummaryCard>
        )}

        {/* What landed in the float bank account, what the KHI EXPENSE group has
            spent out of it, and what is therefore left. */}
        {canExpenseVouchers && (
        <SummaryCard
          title={`Expense KHI (${monthLabel})`}
          href={cardHref("expense-khi")}
          active={isExpense}
          footer={
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-medium text-muted-foreground">Balance in hand</span>
              <span
                className={cn(
                  "shrink-0 text-sm font-bold tabular-nums",
                  floatBalance < 0 && "text-destructive",
                )}
              >
                {money(sym(floatCurrency), floatBalance)}
              </span>
            </div>
          }
        >
          {floatMissing.length > 0 ? (
            <div className="py-1 text-sm text-muted-foreground">
              Not found in the chart of accounts: {floatMissing.join(", ")}.
            </div>
          ) : (
            <StatRow>
              <StatCol value={money(sym(floatCurrency), floatReceived)} label="Received" />
              <StatCol value={money(sym(floatCurrency), floatSpent)} label="Spent" align="right" />
            </StatRow>
          )}
        </SummaryCard>
        )}

      </div>

      {/* Which contracts are running out — the dashboard's default report, right
          after the cards. Clicking a card replaces it with that card's own
          drill-down, so only one report is ever on screen. It streams on its own
          so the cards are never held back by the lease queries. */}
      {!selected && !isBank && !isCash && !isExpense && !expenseOnly && (canRentalUae || canRentalPk) && (
        <Suspense fallback={<RenewalsSkeleton />}>
          <LeaseRenewals companyId={companyId} />
        </Suspense>
      )}

      {/* Where the expense money went, account-wise and tag-wise. An assistant
          gets it without clicking — it is the only report they have. */}
      {canExpenseVouchers && (isExpense || expenseOnly) && (
        <Suspense fallback={<DetailSkeleton />}>
          <ExpenseReport
            companyId={companyId}
            month={thisMonth}
            bankAccountId={floatBankId}
            expenseAccountIds={[...floatExpenseIds]}
            bankAccountName={EXPENSE_KHI_BANK_ACCOUNT}
            expenseGroupName={EXPENSE_KHI_EXPENSE_GROUP}
          />
        </Suspense>
      )}

      {/* The selected tab's detail/report renders here — below ALL the cards.
          It streams: the cards paint as soon as the page's own data is in, and
          the panel drops in when its report is ready, rather than the whole
          screen waiting on it. The key restarts the fallback whenever the
          filters change, so a re-filter shows the skeleton too. */}
      {(selected || isBank || isCash) && !expenseOnly && (
        <Suspense
          key={`${selected}-${isBank}-${isCash}-${rangeFrom}-${rangeTo}-${tenantFilter}-${propertyFilter}-${showHistory}`}
          fallback={<DetailSkeleton />}
        >
          <DetailPanel
            companyId={companyId}
            selected={selected}
            isBank={isBank}
            isCash={isCash}
            symbol={selected ? sym(BALANCE_PANELS[selected].currency) : ""}
            dateFrom={dateFrom}
            dateTo={dateTo}
            rangeFrom={rangeFrom}
            rangeTo={rangeTo}
            tenant={tenant}
            property={property}
            tenantFilter={tenantFilter}
            propertyFilter={propertyFilter}
            showHistory={showHistory}
            onAccount={onAccount}
            bankAccounts={bankOnly}
            cashAccounts={cashOnly}
            ledger={(ledgerRows ?? []) as unknown as BalanceLedgerRow[]}
            coaCountryById={coaCountryById}
            fixedAssetAccountIds={fixedAssetAccountIds}
            symbolByCode={symbolByCode}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Placeholder while the renewal timeline loads. */
function RenewalsSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Contract renewals</p>
      <div className="mt-3 space-y-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-5 animate-pulse rounded-sm bg-muted" />
        ))}
      </div>
    </div>
  );
}

/** Placeholder while the drill-down loads, so a click lands on something. */
function DetailSkeleton() {
  return (
    <Card className="border-ledger-dark/40">
      <CardHeader className="border-b pb-4">
        <CardTitle className="text-muted-foreground">Loading report…</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 px-5 py-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-6 animate-pulse rounded bg-muted" />
        ))}
      </CardContent>
    </Card>
  );
}

/**
 * The selected card's drill-down. It is its own async component so the dashboard
 * can stream it: the cards render first and this arrives when its report is
 * ready, instead of the whole page waiting on the slowest query.
 */
async function DetailPanel({
  companyId,
  selected,
  isBank,
  isCash,
  symbol,
  dateFrom,
  dateTo,
  rangeFrom,
  rangeTo,
  tenant,
  property,
  tenantFilter,
  propertyFilter,
  showHistory,
  bankAccounts,
  cashAccounts,
  ledger,
  coaCountryById,
  fixedAssetAccountIds,
  symbolByCode,
  onAccount,
}: {
  companyId: string;
  selected: PanelKey | "";
  isBank: boolean;
  isCash: boolean;
  symbol: string;
  dateFrom: string | null;
  dateTo: string | null;
  rangeFrom: string | null;
  rangeTo: string | null;
  tenant: string;
  property: string;
  tenantFilter: string | null;
  propertyFilter: string | null;
  /** Show the settled past months instead of what is still owed. */
  showHistory: boolean;
  /** Rent received but not yet set against a bill, by country. */
  onAccount: Record<string, number>;
  bankAccounts: { id: string; code: string; name: string; symbol: string; balance: number }[];
  cashAccounts: { id: string; code: string; name: string; symbol: string; balance: number }[];
  ledger: BalanceLedgerRow[];
  coaCountryById: Map<string, string | null>;
  fixedAssetAccountIds: Set<string>;
  symbolByCode: Map<string, string>;
}) {
  const detail = selected
    ? await loadDetail(
        companyId,
        selected,
        symbol,
        rangeFrom,
        rangeTo,
        tenantFilter,
        propertyFilter,
        showHistory,
        onAccount,
        ledger,
        coaCountryById,
        fixedAssetAccountIds,
        symbolByCode,
      )
    : isBank
      ? bankDetail(bankAccounts, "Bank Balances")
      : isCash
        ? bankDetail(cashAccounts, "Cash Balances")
        : null;
  if (!detail) return null;

  // The rent-balance detail panels support a date range, and the rent ones also
  // hand back the tenants and properties they cover.
  const rentPanelDetail = detail as {
    tenantOptions?: string[];
    propertyOptions?: string[];
    liveCount?: number;
    historyCount?: number;
  };
  const rentFilters = rentPanelDetail.tenantOptions
    ? { tenants: rentPanelDetail.tenantOptions, properties: rentPanelDetail.propertyOptions ?? [] }
    : null;
  // Which sheet is being read: what is still owed, or the months already
  // settled. Carrying the current filters across, so switching does not reset
  // the date range or the tenant you were looking at.
  const sheetHref = (history: boolean) => {
    const q = new URLSearchParams({ panel: selected });
    if (dateFrom) q.set("from", dateFrom);
    if (dateTo) q.set("to", dateTo);
    if (tenantFilter) q.set("tenant", tenantFilter);
    if (propertyFilter) q.set("property", propertyFilter);
    if (history) q.set("history", "1");
    return `/dashboard?${q.toString()}`;
  };
  const detailPanelKey = selected;
  const showDateRange = detailPanelKey !== "";

  return (
    <Card className="border-ledger-dark/40">
      <CardHeader className="border-b pb-4">
        <CardTitle>{detail.title}</CardTitle>
        <CardAction className="flex flex-wrap items-end gap-2">
          {rentFilters && (
            <div className="flex items-end gap-1">
              <Button asChild variant={showHistory ? "ghost" : "default"} size="sm">
                <Link href={sheetHref(false)}>Balance ({rentPanelDetail.liveCount ?? 0})</Link>
              </Button>
              <Button asChild variant={showHistory ? "default" : "ghost"} size="sm">
                <Link href={sheetHref(true)}>History ({rentPanelDetail.historyCount ?? 0})</Link>
              </Button>
            </div>
          )}
          {showDateRange && (
            <form method="get" action="/dashboard" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="panel" value={detailPanelKey} />
              {showHistory && <input type="hidden" name="history" value="1" />}
              <label className="flex flex-col text-[0.7rem] font-medium text-muted-foreground">
                From
                <input
                  type="date"
                  name="from"
                  defaultValue={rangeFrom ?? ""}
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                />
              </label>
              <label className="flex flex-col text-[0.7rem] font-medium text-muted-foreground">
                To
                <input
                  type="date"
                  name="to"
                  defaultValue={rangeTo ?? ""}
                  className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                />
              </label>
              {rentFilters && (
                <>
                  <label className="flex flex-col text-[0.7rem] font-medium text-muted-foreground">
                    Tenant
                    <select
                      name="tenant"
                      defaultValue={tenant}
                      className="h-8 max-w-[12rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
                    >
                      <option value="">All tenants</option>
                      {rentFilters.tenants.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col text-[0.7rem] font-medium text-muted-foreground">
                    Property
                    <select
                      name="property"
                      defaultValue={property}
                      className="h-8 max-w-[12rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
                    >
                      <option value="">All properties</option>
                      {rentFilters.properties.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <Button type="submit" variant="outline" size="sm">
                Apply
              </Button>
              {(dateFrom || dateTo || tenantFilter || propertyFilter) && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/dashboard?panel=${detailPanelKey}`}>Clear</Link>
                </Button>
              )}
            </form>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">Close</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{detail.body}</CardContent>
    </Card>
  );
}

// Cash / Bank drill-down — each account and its balance, shown in that
// account's own currency with its symbol.
function bankDetail(
  accounts: { id: string; code: string; name: string; symbol: string; balance: number }[],
  title: string,
) {
  return {
    title,
    body: (
      <Table className="[&_td]:first:pl-5 [&_td]:last:pr-5 [&_th]:first:pl-5 [&_th]:last:pr-5">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Account</TableHead>
            <TableHead>Currency</TableHead>
            <TableHead className="text-right">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.map((a) => (
            <TableRow key={a.code}>
              <TableCell>
                <Link
                  href={`/reports/general-ledger?accountIds=${a.id}`}
                  className="hover:underline"
                  title="Open ledger"
                >
                  <span className="font-mono text-xs text-muted-foreground">{formatAccountCode(a.code)}</span>{" "}
                  <span className="text-primary">{a.name}</span>
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">{a.symbol || "—"}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">{drCr(a.symbol, a.balance)}</TableCell>
            </TableRow>
          ))}
          {accounts.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                No cash or bank accounts yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    ),
  };
}

/** The ledger columns the balances drill-down reads, as fetched by the page. */
type BalanceLedgerRow = {
  account_id: string;
  account_code: string;
  account_name: string;
  cost_center_country: string | null;
  currency_code: string | null;
  doc_debit_amount: number;
  doc_credit_amount: number;
  is_cash: boolean;
  is_bank: boolean;
  is_tenant_account: boolean;
  is_fixed_asset_account: boolean;
};

// Detail report for a selected card — figures in the country's own currency.
// The balances panels are computed from the ledger the page already loaded; only
// the rent panels go back to the database.
async function loadDetail(
  companyId: string,
  key: PanelKey,
  symbol: string,
  dateFrom: string | null,
  dateTo: string | null,
  tenant: string | null,
  property: string | null,
  showHistory: boolean,
  onAccount: Record<string, number>,
  ledger: BalanceLedgerRow[],
  coaCountryById: Map<string, string | null>,
  fixedAssetAccountIds: Set<string>,
  symbolByCode: Map<string, string>,
) {
  const supabase = await createClient();
  const cfg = BALANCE_PANELS[key];
  const sym = (code: string) => symbolByCode.get(code) ?? code;
  const fmt = (n: number) => money(symbol, n);

  if (cfg.kind === "balances") {
    // Nothing is fetched here: the page's own ledger query already covers these
    // rows, and the account's own country and the fixed-asset set were resolved
    // alongside it. Clicking the card used to repeat both, which is what made
    // the panel slow to open.
    //
    // Nothing is filtered out by country either. This is the whole receivables
    // and payables list — a party with no country used to fall through both of
    // the country cards and appear on neither — so each row carries the country
    // it was attributed to, and an account holding two currencies is two rows
    // rather than one total that adds dollars into rupees.
    type Row = {
      id: string;
      code: string;
      name: string;
      country: string;
      currency: string;
      debit: number;
      credit: number;
    };
    const byKey = new Map<string, Row>();
    for (const r of ledger) {
      if (isExcludedFromBalances(r) || fixedAssetAccountIds.has(r.account_id as string)) continue;
      const country =
        normCountry((r.cost_center_country as string | null) ?? coaCountryById.get(r.account_id as string)) ?? "";
      const currency = (r.currency_code as string | null) ?? "";
      const k = `${r.account_id}|${currency}`;
      const a =
        byKey.get(k) ??
        ({
          id: r.account_id as string,
          code: r.account_code as string,
          name: r.account_name as string,
          country,
          currency,
          debit: 0,
          credit: 0,
        } satisfies Row);
      a.debit += Number(r.doc_debit_amount);
      a.credit += Number(r.doc_credit_amount);
      byKey.set(k, a);
    }
    // Present each account by its net balance (one side), matching the card.
    const rows = [...byKey.values()]
      .map((a) => {
        const net = a.debit - a.credit;
        return { ...a, debit: net >= 0 ? net : 0, credit: net < 0 ? -net : 0, net };
      })
      .filter((a) => Math.abs(a.net) >= 0.005)
      .sort(
        (a, b) =>
          (BALANCE_COUNTRY_ORDER[a.country] ?? 99) - (BALANCE_COUNTRY_ORDER[b.country] ?? 99) ||
          a.currency.localeCompare(b.currency) ||
          a.code.localeCompare(b.code),
      );

    // The country and currency head their group rather than repeating down two
    // columns, so an account row carries only the figures. Currencies do not
    // add, so each group closes with its own total and there is none under the
    // table.
    const groupStartsAt = new Set<number>();
    const groupEndsAt = new Set<number>();
    rows.forEach((r, i) => {
      const prev = rows[i - 1];
      const next = rows[i + 1];
      if (!prev || prev.country !== r.country || prev.currency !== r.currency) groupStartsAt.add(i);
      if (!next || next.country !== r.country || next.currency !== r.currency) groupEndsAt.add(i);
    });
    const subtotalAt = (i: number) => {
      const r = rows[i];
      let debit = 0;
      let credit = 0;
      for (const x of rows) {
        if (x.country !== r.country || x.currency !== r.currency) continue;
        debit += x.debit;
        credit += x.credit;
      }
      return { debit, credit };
    };

    return {
      title: "Receivables & payables",
      body: (
        <Table className="[&_td]:first:pl-5 [&_td]:last:pr-5 [&_th]:first:pl-5 [&_th]:last:pr-5">
          {/* The ledger green of the cards above, so the report reads as part
              of the card it opened from rather than a panel of its own. */}
          <TableHeader className="bg-ledger-dark text-white [&_tr]:border-white/20">
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-white">Account</TableHead>
              <TableHead className="text-right text-white">Debit</TableHead>
              <TableHead className="text-right text-white">Credit</TableHead>
              <TableHead className="text-right text-white">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((a, i) => {
              const cur = sym(a.currency) || a.currency;
              const show = (n: number) => (Math.abs(n) < 0.005 ? "" : money(cur, n));
              const sub = groupEndsAt.has(i) ? subtotalAt(i) : null;
              const heading = `${BALANCE_COUNTRY_LABEL[a.country] ?? a.country}${
                a.currency ? ` · ${a.currency}` : ""
              }`;
              return (
                <Fragment key={`${a.id}-${a.currency}`}>
                  {groupStartsAt.has(i) && (
                    // The country heads its group in the strong treatment: it
                    // is the line a reader scans for. Its total closes the
                    // group quietly underneath.
                    <TableRow className="bg-ledger-dark hover:bg-ledger-dark">
                      <TableCell
                        colSpan={4}
                        className="py-1.5 text-xs font-semibold uppercase tracking-wide text-white"
                      >
                        {heading}
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow>
                    <TableCell className="pl-8">
                      <Link
                        href={`/reports/general-ledger?accountIds=${a.id}`}
                        className="text-primary hover:underline"
                        title={`${formatAccountCode(a.code)} — open ledger`}
                      >
                        {a.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{show(a.debit)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{show(a.credit)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {money(cur, Math.abs(a.net))} {a.net >= 0 ? "Dr" : "Cr"}
                    </TableCell>
                  </TableRow>
                  {sub && (
                    <TableRow className="border-t border-border bg-muted/50 font-semibold hover:bg-muted/50">
                      <TableCell className="font-medium">Total — {heading}</TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {Math.abs(sub.debit) < 0.005 ? "" : money(cur, sub.debit)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {Math.abs(sub.credit) < 0.005 ? "" : money(cur, sub.credit)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {money(cur, Math.abs(sub.debit - sub.credit))} {sub.debit - sub.credit >= 0 ? "Dr" : "Cr"}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No receivables or payables yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      ),
    };
  }

  // Rent detail — invoices for the country, in the country currency. Rent is the
  // gross billed to the tenant; Management is the agent (SAMAD RENT) cut; Balance
  // Rent is the owner's net rent; Outstanding is the still-uncollected net rent.
  // Zero-outstanding (fully-paid) invoices are kept in the list, not hidden.
  let rentQuery = supabase
    .schema("reporting")
    .from("v_rental_income")
    .select(
      "invoice_id, voucher_no, invoice_date, due_date, tenant_name, asset_code, asset_name, amount, agent_share, net_amount, other_expenses, net_outstanding",
    )
    .eq("company_id", companyId)
    .eq("country", cfg.rentCountry);
  if (dateFrom) rentQuery = rentQuery.gte("invoice_date", dateFrom);
  if (dateTo) rentQuery = rentQuery.lte("invoice_date", dateTo);
  const { data } = await rentQuery.order("due_date");

  const rawRows = data ?? [];
  // `due_date` is when the money falls due; the RENT MONTH is what it pays for,
  // and the two are not the same the moment rent is billed in advance. Both are
  // carried so a row can say which month it is for.
  type RentRow = (typeof rawRows)[number] & { _rowKey?: string; _rentFrom?: string; _rentTill?: string };
  let rows: RentRow[] = rawRows as RentRow[];

  // Rent billed off a payment schedule carries its month on the SCHEDULE row,
  // not on the invoice: an advance instalment for September is dated due in
  // August, and both then look identical in a list ordered by due date. Read the
  // schedule so each row can say the month it actually pays for.
  const invoiceIds = rawRows.map((r) => r.invoice_id as string).filter(Boolean);
  const rentMonthByInvoice = new Map<string, string>();
  // The lease behind each invoice, so a rent period is clipped to the tenancy
  // instead of running to a month end the lease never reached.
  const leasePeriodByInvoice = new Map<string, { start: string; end: string }>();
  if (invoiceIds.length) {
    const invoiceTable = cfg.rentCountry === "PK" ? "pk_rent_invoices" : "uae_rent_invoices";
    const scheduleTable = cfg.rentCountry === "PK" ? "pk_payment_schedules" : "uae_payment_schedules";
    const leaseTable = cfg.rentCountry === "PK" ? "pk_leases" : "uae_leases";
    const { data: schedLinks } = await supabase
      .schema("rental")
      .from(invoiceTable as "uae_rent_invoices")
      .select("id, schedule_id, lease_id")
      .in("id", invoiceIds);
    const invRows = (schedLinks as { id: string; schedule_id: string | null; lease_id: string | null }[]) ?? [];

    const scheduleIds = invRows.map((l) => l.schedule_id).filter((x): x is string => Boolean(x));
    const leaseIds = [...new Set(invRows.map((l) => l.lease_id).filter((x): x is string => Boolean(x)))];
    const [{ data: scheds }, { data: leaseRows }] = await Promise.all([
      scheduleIds.length
        ? supabase
            .schema("rental")
            .from(scheduleTable as "uae_payment_schedules")
            .select("id, due_date")
            .in("id", scheduleIds)
        : Promise.resolve({ data: [] as { id: string; due_date: string }[] }),
      leaseIds.length
        ? supabase
            .schema("rental")
            .from(leaseTable as "uae_leases")
            .select("id, lease_start, lease_end")
            .in("id", leaseIds)
        : Promise.resolve({ data: [] as { id: string; lease_start: string; lease_end: string }[] }),
    ]);

    const dueBySchedule = new Map(((scheds as { id: string; due_date: string }[]) ?? []).map((x) => [x.id, x.due_date]));
    const periodByLease = new Map(
      ((leaseRows as { id: string; lease_start: string; lease_end: string }[]) ?? []).map((l) => [
        l.id,
        { start: l.lease_start, end: l.lease_end },
      ]),
    );
    for (const l of invRows) {
      const due = l.schedule_id ? dueBySchedule.get(l.schedule_id) : undefined;
      if (due) rentMonthByInvoice.set(l.id, due);
      const period = l.lease_id ? periodByLease.get(l.lease_id) : undefined;
      if (period) leasePeriodByInvoice.set(l.id, period);
    }
  }

  // First and last day of the month a date falls in.
  const firstOfMonth = (d: string) => `${d.slice(0, 7)}-01`;
  const lastOfMonth = (d: string) =>
    `${d.slice(0, 7)}-${String(new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
  /** The days a block of months actually bills, clipped to the tenancy. */
  const rentPeriod = (fromMonth: string, toMonth: string, lease?: { start: string; end: string }) => {
    const from = firstOfMonth(fromMonth);
    const till = lastOfMonth(toMonth);
    return {
      from: lease && lease.start > from ? lease.start : from,
      till: lease && lease.end < till ? lease.end : till,
    };
  };

  // Spread a combined HH/UAE invoice (one voucher for a multi-month period) into
  // monthly rows, so the Rent Balance shows the rent due each month — current
  // month due, later months upcoming — while the ledger keeps a single entry.
  if (cfg.rentCountry === "UAE") {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const monthFirsts = billingMonthStarts;

    const ids = rawRows.map((r) => r.invoice_id as string).filter(Boolean);
    const { data: invMeta } = ids.length
      ? await supabase
          .schema("rental")
          .from("uae_rent_invoices")
          .select("id, lease_id, schedule_id")
          .in("id", ids)
      : { data: [] };
    const metaById = new Map(
      ((invMeta as { id: string; lease_id: string; schedule_id: string | null }[]) ?? []).map((m) => [m.id, m]),
    );

    // A combined voucher holds ONE invoice for MANY properties. Resolve it to
    // the voucher's property leases (shared document number) so the Rent Balance
    // lists every property, month by month — current month due, later months
    // upcoming — even though the ledger keeps a single combined entry. The
    // invoice's own row in v_rental_income only carries the first property, which
    // is why the others (e.g. SHAMAL) never appeared here before.
    const firstLeaseIds = [...new Set([...metaById.values()].map((m) => m.lease_id).filter(Boolean))];
    const { data: firstLeases } = firstLeaseIds.length
      ? await supabase
          .schema("rental")
          .from("uae_leases")
          .select("id, document_no")
          .in("id", firstLeaseIds)
      : { data: [] };
    const docByFirstLease = new Map(
      ((firstLeases as { id: string; document_no: string | null }[]) ?? []).map((l) => [l.id, l.document_no]),
    );
    const docNos = [...new Set([...docByFirstLease.values()].filter((d): d is string => Boolean(d)))];

    type VLease = {
      id: string;
      document_no: string | null;
      asset_id: string | null;
      rental_amount: number;
      lease_start: string;
      lease_end: string;
      lease_type: string | null;
    };
    const { data: voucherLeases } = docNos.length
      ? await supabase
          .schema("rental")
          .from("uae_leases")
          .select("id, document_no, asset_id, rental_amount, lease_start, lease_end, lease_type")
          .in("document_no", docNos)
          .is("deleted_at", null)
          .order("created_at")
      : { data: [] };
    const leasesByDoc = new Map<string, VLease[]>();
    for (const l of (voucherLeases as VLease[]) ?? []) {
      const k = l.document_no as string;
      const list = leasesByDoc.get(k) ?? [];
      list.push(l);
      leasesByDoc.set(k, list);
    }

    const assetIds = [...new Set(((voucherLeases as VLease[]) ?? []).map((l) => l.asset_id).filter(Boolean))] as string[];
    const { data: assetRows } = assetIds.length
      ? await supabase.schema("assets").from("assets").select("id, asset_code, asset_name").in("id", assetIds)
      : { data: [] };
    const assetById = new Map(
      ((assetRows as { id: string; asset_code: string; asset_name: string }[]) ?? []).map((a) => [a.id, a]),
    );

    const leaseIdsAll = ((voucherLeases as VLease[]) ?? []).map((l) => l.id);
    // Per-property payment terms — its own error-tolerant query, so the dashboard
    // works before the uae_leases.payment_terms migration (defaults to monthly).
    const { data: termRows } = leaseIdsAll.length
      ? await supabase.schema("rental").from("uae_leases").select("id, payment_terms").in("id", leaseIdsAll)
      : { data: [] };
    const termsByLease = new Map(
      ((termRows as { id: string; payment_terms: string | null }[]) ?? []).map((t) => [t.id, t.payment_terms]),
    );
    const { data: expRows } = leaseIdsAll.length
      ? await supabase.schema("rental").from("lease_expenses").select("lease_id, amount").in("lease_id", leaseIdsAll)
      : { data: [] };
    const expByLease = new Map<string, number>();
    for (const e of (expRows as { lease_id: string; amount: number }[]) ?? []) {
      expByLease.set(e.lease_id, (expByLease.get(e.lease_id) ?? 0) + Number(e.amount));
    }

    rows = rawRows.flatMap((r) => {
      const meta = metaById.get(r.invoice_id as string);
      const docNo = meta ? docByFirstLease.get(meta.lease_id) : null;
      const vLeasesRaw = docNo ? leasesByDoc.get(docNo) ?? [] : [];
      // Guard the display: if a stray duplicate lease exists for the same
      // property in a voucher, keep only the most recent so a property never
      // shows twice here (leases come ordered oldest-first, so the last wins).
      const byAsset = new Map<string, VLease>();
      for (const l of vLeasesRaw) if (l.asset_id) byAsset.set(l.asset_id, l);
      const vLeases = [...byAsset.values()];
      // Not an expandable combined voucher (schedule-based, or leases missing) →
      // keep the invoice's single row as-is.
      if (!meta || meta.schedule_id || vLeases.length === 0) {
        const month = rentMonthByInvoice.get(r.invoice_id as string) ?? (r.due_date as string);
        const period = rentPeriod(month, month, leasePeriodByInvoice.get(r.invoice_id as string));
        return [{ ...r, _rentFrom: period.from, _rentTill: period.till } as RentRow];
      }

      // Preserve the invoice's paid proportion so a part-paid voucher still shows
      // the right outstanding per property/month.
      const invNet = Number(r.net_amount) || 0;
      const invOut = Number(r.net_outstanding) || 0;
      const paidRatio = invNet > 0 ? invOut / invNet : 1;

      const out: RentRow[] = [];
      for (const lease of vLeases) {
        const asset = lease.asset_id ? assetById.get(lease.asset_id) : null;
        const months = monthFirsts(lease.lease_start, lease.lease_end);
        const n = months.length;
        const isHh = lease.lease_type === "hh";
        const monthlyRent = Number(lease.rental_amount) || 0;
        const monthlyShare = round2(monthlyRent * (isHh ? 0.1 : 0.05));
        const fullExp = expByLease.get(lease.id) ?? 0; // whole-period expense total
        // This property's OWN payment terms drive its due schedule.
        const terms = termsByLease.get(lease.id) ?? "monthly";
        const common = {
          asset_code: asset?.asset_code ?? r.asset_code,
          asset_name: asset?.asset_name ?? r.asset_name,
        };
        // Each instalment covers `count` months and falls due in its first month.
        for (const ch of rentDueChunks(months, terms)) {
          const rent = round2(monthlyRent * ch.count);
          const share = round2(monthlyShare * ch.count);
          const exp = round2(fullExp * (ch.count / n));
          const net = round2(rent - share - exp);
          out.push({
            ...r,
            ...common,
            due_date: ch.dueMonth,
            amount: rent,
            agent_share: share,
            other_expenses: exp,
            net_amount: net,
            net_outstanding: round2(net * paidRatio),
            ...(() => {
              const period = rentPeriod(ch.dueMonth, ch.lastMonth, {
                start: lease.lease_start,
                end: lease.lease_end,
              });
              return { _rentFrom: period.from, _rentTill: period.till };
            })(),
            _rowKey: `${r.invoice_id}-${lease.id}-${ch.dueMonth}`,
          } as RentRow);
        }
      }
      return out;
    });
    rows.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  }

  // Every row that has not been given a rent month by the expansion above takes
  // it from its schedule, falling back to the due date when a one-off invoice
  // has no schedule behind it.
  rows = rows.map((r) => {
    if (r._rentFrom) return r;
    const month = rentMonthByInvoice.get(r.invoice_id as string) ?? (r.due_date as string);
    const period = rentPeriod(month, month, leasePeriodByInvoice.get(r.invoice_id as string));
    return { ...r, _rentFrom: period.from, _rentTill: period.till } as RentRow;
  });

  // The pickers list what this range holds, taken BEFORE filtering so choosing a
  // tenant never empties the property list (or the other way round).
  const tenantOptions = [...new Set(rows.map((r) => String(r.tenant_name ?? "")).filter(Boolean))].sort();
  const propertyOptions = [...new Set(rows.map((r) => String(r.asset_name ?? "")).filter(Boolean))].sort();
  if (tenant) rows = rows.filter((r) => String(r.tenant_name ?? "") === tenant);
  if (property) rows = rows.filter((r) => String(r.asset_name ?? "") === property);

  const nowDate = today();
  // A month that owes nothing is history: it answers "what did we collect", not
  // "what is still owed", and burying the few live rows under dozens of settled
  // ones is what made the sheet hard to read. Anything still owing stays on the
  // balance sheet however old — an unpaid August row is exactly what the sheet
  // is for — but a settled one goes, including this month's. A row showing
  // nothing outstanding is not a balance.
  const paidAhead = onAccount[cfg.rentCountry] ?? 0;
  const isSettled = (r: RentRow) => Number(r.net_outstanding) <= 0.005;
  const historyRows = rows.filter(isSettled);
  const liveRows = rows.filter((r) => !isSettled(r));
  rows = showHistory ? historyRows : liveRows;
  // PK Rent Balance omits the Management (agent share) and Other Expenses columns
  // — those only apply to UAE/HH leases.
  const showAgentCols = cfg.rentCountry !== "PK";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dueMonth = (d: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})/.exec(String(d ?? ""));
    return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "—";
  };
  // The month (or run of months) a row's rent pays for. An instalment covering a
  // whole advance period names both ends, so a single row is never mistaken for
  // one month's rent.
  const rentMonthLabel = (r: RentRow) => {
    const from = r._rentFrom;
    if (!from) return "—";
    const till = r._rentTill;
    if (!till || till.slice(0, 7) === from.slice(0, 7)) return dueMonth(from);
    return `${dueMonth(from)} – ${dueMonth(till)}`;
  };
  const totals = rows.reduce(
    (acc, r) => ({
      rent: acc.rent + Number(r.amount),
      share: acc.share + Number(r.agent_share),
      expenses: acc.expenses + Number(r.other_expenses),
      net: acc.net + Number(r.net_amount),
      outstanding: acc.outstanding + Number(r.net_outstanding),
    }),
    { rent: 0, share: 0, expenses: 0, net: 0, outstanding: 0 },
  );
  // Per-month subtotals for every amount column (rows are ordered by due date,
  // so months are contiguous), shown as a total row at the end of each month.
  const monthTotals = new Map<
    string,
    { rent: number; share: number; expenses: number; net: number; received: number; outstanding: number }
  >();
  for (const r of rows) {
    const k = String(r.due_date ?? "").slice(0, 7);
    const t = monthTotals.get(k) ?? { rent: 0, share: 0, expenses: 0, net: 0, received: 0, outstanding: 0 };
    const bal = Number(r.net_amount);
    const out = Number(r.net_outstanding);
    t.rent += Number(r.amount);
    t.share += Number(r.agent_share);
    t.expenses += Number(r.other_expenses);
    t.net += bal;
    t.received += bal - out;
    t.outstanding += out;
    monthTotals.set(k, t);
  }

  // Columns: Date, Voucher, Due Month, Rent Month, Rent Start – Till, Property,
  // Tenant, Rent, [Management, Other Expenses], Balance Rent, Receipt,
  // Outstanding.
  const colCount = showAgentCols ? 13 : 11;

  return {
    title: `${showHistory ? "Rent History" : "Rent Balance"} — ${cfg.label}`,
    tenantOptions,
    propertyOptions,
    liveCount: liveRows.length,
    historyCount: historyRows.length,
    body: (
      <Table
        className="min-w-[1020px] [&_td]:first:pl-5 [&_td]:last:pr-5 [&_th]:first:pl-5 [&_th]:last:pr-5"
        containerClassName="overflow-x-auto"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Date</TableHead>
            <TableHead>Voucher No</TableHead>
            <TableHead>Due Month</TableHead>
            <TableHead>Rent Month</TableHead>
            <TableHead>Rent Start – Till</TableHead>
            <TableHead>Property</TableHead>
            <TableHead>Tenant</TableHead>
            <TableHead className="text-right">Rent</TableHead>
            {showAgentCols && <TableHead className="text-right">Management</TableHead>}
            {showAgentCols && <TableHead className="text-right">Other Expenses</TableHead>}
            <TableHead className="text-right">Balance Rent</TableHead>
            <TableHead className="text-right">Receipt</TableHead>
            <TableHead className="text-right">Outstanding</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.flatMap((r, i) => {
            // net_amount is already the Balance Rent (Rent − Management − Other
            // Expenses); Outstanding = Balance Rent − receipts.
            const balanceRent = Number(r.net_amount);
            const outstanding = Number(r.net_outstanding);
            const received = balanceRent - outstanding;
            const overdue = isRentOverdue(r.due_date as string, nowDate);
            // Fully-paid rows (nothing outstanding) get a light-green background;
            // a still-owing row that is overdue paints only its Outstanding cell red.
            const paid = outstanding <= 0;
            // Rows are ordered by due date, so due months are contiguous. Emit a
            // highlighted month band whenever the due month changes, grouping the
            // list month-wise.
            const monthKey = String(r.due_date ?? "").slice(0, 7);
            const prevKey = i > 0 ? String(rows[i - 1].due_date ?? "").slice(0, 7) : null;
            const mt = monthTotals.get(monthKey) ?? {
              rent: 0,
              share: 0,
              expenses: 0,
              net: 0,
              received: 0,
              outstanding: 0,
            };
            // The month band (green bar) also carries that month's column totals,
            // so no separate subtotal row is needed — which makes it a total row,
            // and it is drawn like one: a solid band rather than the 15% tint it
            // used to be, which sat so close to the rows around it that the
            // month's figures read as just another line of the list.
            //
            // Green, where the grand total at the foot is navy: one says "this
            // month adds up to", the other "the whole sheet adds up to", and a
            // sheet of a dozen navy bands would say neither.
            const bandCell = "bg-ledger py-1.5 text-right font-mono text-xs font-semibold tabular-nums text-white";
            const monthHeader =
              monthKey !== prevKey ? (
                <TableRow key={`grp-${monthKey}`} className="hover:bg-transparent">
                  <TableCell
                    colSpan={7}
                    className="bg-ledger py-1.5 text-xs font-semibold uppercase tracking-wide text-white"
                  >
                    Due {dueMonth(r.due_date as string)}
                  </TableCell>
                  <TableCell className={bandCell}>{fmt(mt.rent)}</TableCell>
                  {showAgentCols && <TableCell className={bandCell}>{fmt(mt.share)}</TableCell>}
                  {showAgentCols && <TableCell className={bandCell}>{fmt(mt.expenses)}</TableCell>}
                  <TableCell className={bandCell}>{fmt(mt.net)}</TableCell>
                  <TableCell className={bandCell}>{fmt(mt.received)}</TableCell>
                  <TableCell className={bandCell}>{fmt(mt.outstanding)}</TableCell>
                </TableRow>
              ) : null;
            const out = [
              monthHeader,
            <TableRow key={r._rowKey ?? r.invoice_id} className={paid ? "bg-emerald-50 dark:bg-emerald-950/30" : undefined}>
              <TableCell className="text-muted-foreground">{formatDate(r.invoice_date)}</TableCell>
              <TableCell>{r.voucher_no ? formatVoucherNo(r.voucher_no) : "Draft"}</TableCell>
              {/* When the money falls due... */}
              <TableCell className={cn("whitespace-nowrap", overdue ? "text-destructive" : "text-muted-foreground")}>
                {dueMonth(r.due_date as string)}
              </TableCell>
              {/* ...and what it is FOR, which in an advance month is a different
                  month again, with the exact days it covers beside it. */}
              <TableCell className="whitespace-nowrap font-medium">{rentMonthLabel(r)}</TableCell>
              <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                {r._rentFrom ? `${formatDate(r._rentFrom)} – ${formatDate(r._rentTill ?? r._rentFrom)}` : "—"}
              </TableCell>
              <TableCell>{r.asset_name}</TableCell>
              <TableCell>{r.tenant_name}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">{fmt(Number(r.amount))}</TableCell>
              {showAgentCols && (
                <TableCell className="text-right font-mono tabular-nums">{fmt(Number(r.agent_share))}</TableCell>
              )}
              {showAgentCols && (
                <TableCell className="text-right font-mono tabular-nums">{fmt(Number(r.other_expenses))}</TableCell>
              )}
              <TableCell className="text-right font-mono tabular-nums">{fmt(balanceRent)}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">{fmt(received)}</TableCell>
              <TableCell
                className={cn(
                  "text-right font-mono tabular-nums",
                  overdue && !paid && "bg-red-100 font-medium text-destructive dark:bg-red-950/40",
                )}
              >
                {fmt(outstanding)}
              </TableCell>
            </TableRow>,
            ];
            return out;
          })}
          {rows.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={colCount} className="py-10 text-center text-muted-foreground">
                {showHistory
                  ? `No settled months for ${cfg.label} in this period.`
                  : `Nothing outstanding for ${cfg.label} in this period.`}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {rows.length > 0 && (
          <tfoot>
            <TableRow className={TABLE_TOTAL_ROW}>
              <TableCell colSpan={6} className="font-medium">
                Total
              </TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.rent)}</TableCell>
              {showAgentCols && (
                <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.share)}</TableCell>
              )}
              {showAgentCols && (
                <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.expenses)}</TableCell>
              )}
              <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.net)}</TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.net - totals.outstanding)}</TableCell>
              <TableCell className="text-right font-mono font-semibold tabular-nums">{fmt(totals.outstanding)}</TableCell>
            </TableRow>
            {/* Money already received that no bill has been set against yet.
                Without it the sheet asks for rent that is in the bank. */}
            {!showHistory && paidAhead > 0.005 && (
              <>
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={colCount - 1} className="text-right text-muted-foreground">
                    Paid ahead — received, no bill to set it against yet
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                    −{fmt(paidAhead)}
                  </TableCell>
                </TableRow>
                <TableRow className={TABLE_TOTAL_ROW}>
                  <TableCell colSpan={colCount - 1} className="text-right font-medium">
                    Net still owed
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular-nums">
                    {fmt(totals.outstanding - paidAhead)}
                  </TableCell>
                </TableRow>
              </>
            )}
          </tfoot>
        )}
      </Table>
    ),
  };
}

/**
 * Rent money received but not yet set against a bill, by country.
 *
 * The agent settles his statement and adds next month's rent in the same
 * transfer, before that month's sheet exists to bill it. That money is on the
 * tenant's account and nowhere on the Rent Balance, which is built from
 * invoices — so the sheet said 30,400 owing while 7,988.67 of it was already
 * in the bank. It is shown now, and the balance is net of it.
 *
 * Counted per receipt LINE: the line's amount less whatever it was adjusted
 * against. Only posted receipts, and only lines on an account the rent is
 * billed to.
 */
async function loadOnAccountRent(
  companyId: string,
  tenantAccounts: Map<string, string>,
): Promise<Record<string, number>> {
  const empty = { UAE: 0, PK: 0 } as Record<string, number>;
  if (tenantAccounts.size === 0) return empty;
  const supabase = await createClient();

  const { data: lineRows } = await supabase
    .schema("accounting")
    .from("receipt_voucher_lines")
    .select("id, voucher_id, account_id, amount")
    .in("account_id", [...tenantAccounts.keys()]);
  const lines = ((lineRows ?? []) as { id: string; voucher_id: string; account_id: string; amount: number }[]);
  if (lines.length === 0) return empty;

  const { data: vouchers } = await supabase
    .schema("accounting")
    .from("receipt_vouchers")
    .select("id, journal_entry_id")
    .in("id", [...new Set(lines.map((l) => l.voucher_id))]);
  const entryOf = new Map(
    ((vouchers ?? []) as { id: string; journal_entry_id: string }[]).map((v) => [v.id, v.journal_entry_id]),
  );
  const { data: entries } = await supabase
    .schema("accounting")
    .from("journal_entries")
    .select("id, status")
    .in("id", [...new Set([...entryOf.values()])]);
  const posted = new Set(
    ((entries ?? []) as { id: string; status: string }[]).filter((e) => e.status === "posted").map((e) => e.id),
  );

  const { data: allocRows } = await supabase
    .schema("rental")
    .from("receipt_invoice_allocations")
    .select("receipt_line_id, amount")
    .in("receipt_line_id", lines.map((l) => l.id));
  const allocated = new Map<string, number>();
  for (const a of ((allocRows ?? []) as { receipt_line_id: string | null; amount: number }[])) {
    if (!a.receipt_line_id) continue;
    allocated.set(a.receipt_line_id, (allocated.get(a.receipt_line_id) ?? 0) + Number(a.amount));
  }

  const out = { ...empty };
  for (const l of lines) {
    const entry = entryOf.get(l.voucher_id);
    if (!entry || !posted.has(entry)) continue;
    const spare = Number(l.amount) - (allocated.get(l.id) ?? 0);
    if (spare <= 0.005) continue;
    const country = tenantAccounts.get(l.account_id);
    if (!country) continue;
    out[country] = Math.round((out[country] + spare) * 100) / 100;
  }
  return out;
}
