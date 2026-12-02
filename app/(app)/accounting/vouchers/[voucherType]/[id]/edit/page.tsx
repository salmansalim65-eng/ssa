import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { JournalVoucherForm } from "@/components/vouchers/forms/journal-voucher-form";
import { JvMaintenanceVoucherForm } from "@/components/vouchers/forms/jv-maintenance-voucher-form";
import { MultiCurrencyJournalForm } from "@/components/vouchers/forms/multi-currency-journal-form";
import { OpeningBalanceVoucherForm } from "@/components/vouchers/forms/opening-balance-voucher-form";
import { ExpenseVoucherForm } from "@/components/vouchers/forms/expense-voucher-form";
import { resolveExpenseKhiAccounts, type ChartAccountRow } from "@/lib/accounting/expense-khi";
import { PaymentVoucherForm } from "@/components/vouchers/forms/payment-voucher-form";
import { PdcPaymentVoucherForm } from "@/components/vouchers/forms/pdc-payment-voucher-form";
import { PdcReceiptVoucherForm } from "@/components/vouchers/forms/pdc-receipt-voucher-form";
import { ReceiptVoucherForm } from "@/components/vouchers/forms/receipt-voucher-form";
import {
  ChequeReturnVoucherForm,
  type ReturnablePdcOption,
} from "@/components/vouchers/forms/cheque-return-voucher-form";
import { createClient } from "@/lib/supabase/server";
import { loadOutstandingRentBills } from "@/lib/rental/outstanding-bills";
import { toAccountOptions, type RawAccountRow } from "@/lib/vouchers/account-currency";
import {
  canEditVoucher,
  EDITABLE_STATUSES,
  EDITABLE_WHEN_POSTED,
  getCurrentCompanyId,
} from "@/lib/vouchers/engine";
import { isPhase5VoucherType, VOUCHER_TYPE_LABELS } from "@/lib/vouchers/meta";
import type { JournalEntryStatus } from "@/types/database.types";

// Voucher types whose draft can be re-opened in its form, mapped to their header
// table. All of these are a single journal entry (two-line or a balanced
// multi-line grid).
const EDITABLE_TABLE = {
  receipt_voucher: "receipt_vouchers",
  payment_voucher: "payment_vouchers",
  pdc_payment_voucher: "pdc_payment_vouchers",
  pdc_receipt_voucher: "pdc_receipt_vouchers",
  opening_balance_voucher: "opening_balance_vouchers",
  journal_voucher: "journal_vouchers",
  jv_maintenance_voucher: "jv_maintenance_vouchers",
  multi_currency_journal: "multi_currency_journal_vouchers",
  cheque_return_voucher: "cheque_return_vouchers",
  expense_voucher: "expense_vouchers",
} as const;
type EditableVoucherType = keyof typeof EDITABLE_TABLE;

const MULTI_LINE_TYPES: readonly string[] = ["journal_voucher"];

export default async function EditVoucherPage({
  params,
}: {
  params: Promise<{ voucherType: string; id: string }>;
}) {
  const { voucherType, id } = await params;
  if (!isPhase5VoucherType(voucherType)) notFound();

  const detailHref = `/accounting/vouchers/${voucherType}/${id}`;
  if (!(voucherType in EDITABLE_TABLE)) redirect(detailHref);
  const editableType = voucherType as EditableVoucherType;

  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  const [{ data: accounts }, { data: companyCurrencies }] = await Promise.all([
    supabase
      .schema("accounting")
      .from("chart_of_accounts")
      .select("id, account_code, account_name, currency_id, country, default_cost_center_id")
      .eq("company_id", companyId)
      .eq("is_group", false)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("account_code"),
    supabase
      .schema("core")
      .from("company_currencies")
      .select("currencies:currency_id(id, code)")
      .eq("company_id", companyId)
      .eq("is_active", true),
  ]);

  const accountOptions = toAccountOptions(accounts as RawAccountRow[] | null);
  type RawCurrency = { currencies: { id: string; code: string } | null };

  // The cheque picker offers the cheques still outstanding, plus the one THIS
  // return already names — once posted that cheque reads 'returned', so it would
  // otherwise be missing from its own form.
  let pdcOptions: ReturnablePdcOption[] = [];
  if (voucherType === "cheque_return_voucher") {
    const { data: current } = await supabase
      .schema("accounting")
      .from("cheque_return_vouchers")
      .select("original_pdc_type, original_pdc_id")
      .eq("company_id", companyId)
      .eq("id", id)
      .maybeSingle();
    const keepPayment =
      current?.original_pdc_type === "pdc_payment_voucher" ? (current.original_pdc_id as string) : null;
    const keepReceipt =
      current?.original_pdc_type === "pdc_receipt_voucher" ? (current.original_pdc_id as string) : null;

    const [{ data: pdcPayments }, { data: pdcReceipts }] = await Promise.all([
      supabase
        .schema("accounting")
        .from("pdc_payment_vouchers")
        .select("id, cheque_no, payee")
        .eq("company_id", companyId)
        .or(`pdc_status.eq.pending${keepPayment ? `,id.eq.${keepPayment}` : ""}`),
      supabase
        .schema("accounting")
        .from("pdc_receipt_vouchers")
        .select("id, cheque_no, payer")
        .eq("company_id", companyId)
        .or(`pdc_status.eq.pending${keepReceipt ? `,id.eq.${keepReceipt}` : ""}`),
    ]);
    pdcOptions = [
      ...(pdcPayments ?? []).map((p) => ({
        id: p.id as string,
        type: "pdc_payment_voucher" as const,
        label: `Payment — ${p.cheque_no} (${p.payee})`,
      })),
      ...(pdcReceipts ?? []).map((p) => ({
        id: p.id as string,
        type: "pdc_receipt_voucher" as const,
        label: `Receipt — ${p.cheque_no} (${p.payer})`,
      })),
    ];
  }

  const table = EDITABLE_TABLE[editableType];
  const { data: voucher } = await supabase
    .schema("accounting")
    .from(table)
    .select("*, journal_entries:journal_entry_id(status, created_by, currency_id, exchange_rate)")
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  if (!voucher) notFound();

  const jeEmbed = (voucher as unknown as {
    journal_entries: {
      status: JournalEntryStatus;
      created_by: string | null;
      currency_id: string;
      exchange_rate: number;
    } | null;
  }).journal_entries;
  const status = jeEmbed?.status ?? "draft";

  // The Edit permission opens any voucher; without it you may still open your
  // OWN voucher while it is unposted, so a sent-back voucher can be corrected
  // by the clerk who raised it.
  const canEdit = await canEditVoucher(editableType, {
    status,
    created_by: jeEmbed?.created_by ?? null,
  });
  if (!canEdit) redirect(detailHref);
  // Nothing has reached the ledger while a voucher is draft, pending or sent
  // back, so all three stay editable — a sent-back voucher exists precisely to
  // be corrected, and saving it sends it to the approver again. Two types stay
  // editable even once POSTED: opening balances (they are corrections to the
  // opening figures) and receipts (the update action reverses and re-posts).
  // A rejected voucher is finished and is not reopened.
  const editableWhenPosted = EDITABLE_WHEN_POSTED.includes(voucherType);
  const editable = EDITABLE_STATUSES.includes(status) || (status === "posted" && editableWhenPosted);
  if (!editable) redirect(detailHref);

  const v = voucher as unknown as Record<string, unknown>;

  // Multi-line vouchers (Journal / JV Maintenance) rebuild their grid from the
  // journal entry's lines and take the currency from the entry header.
  const isMultiLine = MULTI_LINE_TYPES.includes(voucherType);
  const isJvMaintenance = voucherType === "jv_maintenance_voucher";
  const isMultiCurrencyJournal = voucherType === "multi_currency_journal";
  // The Journal Voucher keeps its own line grid (cost centre + debit account +
  // credit account + amount) in its dedicated line table; each row expands into
  // a balanced Dr/Cr pair of journal_entry_lines at post time.
  let journalLines: {
    costCenterId: string;
    debitAccountId: string;
    creditAccountId: string;
    amount: number;
  }[] = [];
  if (isMultiLine) {
    const { data: lines } = await supabase
      .schema("accounting")
      .from("journal_voucher_lines")
      .select("cost_center_id, debit_account_id, credit_account_id, amount")
      .eq("voucher_id", id)
      .order("line_no");
    journalLines = (lines ?? []).map((l) => ({
      costCenterId: l.cost_center_id ?? "",
      debitAccountId: l.debit_account_id,
      creditAccountId: l.credit_account_id,
      amount: l.amount,
    }));
  }

  // JV Maintenance keeps its own line grid (one balanced Dr/Cr pair per row) in
  // its dedicated line table, with a per-row billing period and remarks.
  let jvMaintLines: {
    costCenterId: string;
    debitAccountId: string;
    creditAccountId: string;
    amount: number;
    periodFrom: string;
    periodTill: string;
    remarks: string;
  }[] = [];
  if (isJvMaintenance) {
    const { data: lines } = await supabase
      .schema("accounting")
      .from("jv_maintenance_voucher_lines")
      .select("cost_center_id, debit_account_id, credit_account_id, amount, period_from, period_till, remarks")
      .eq("voucher_id", id)
      .order("line_no");
    jvMaintLines = (lines ?? []).map((l) => ({
      costCenterId: l.cost_center_id ?? "",
      debitAccountId: l.debit_account_id,
      creditAccountId: l.credit_account_id,
      amount: l.amount,
      periodFrom: l.period_from ?? "",
      periodTill: l.period_till ?? "",
      remarks: l.remarks ?? "",
    }));
  }

  // The Multi-Currency Journal carries its currency and rate on the entry
  // header, and each line's Amount in that currency. Base is what was stored,
  // so Amount is read back from base rather than from the line's own figure —
  // a line kept in its account's currency holds that currency's amount, not
  // the voucher's.
  let mcjLines: {
    costCenterId: string;
    accountId: string;
    side: "debit" | "credit";
    amount: number;
    accountRate?: number;
    accountAmount?: number;
    remarks: string;
  }[] = [];
  if (isMultiCurrencyJournal && jeEmbed) {
    const headerRate = Number(jeEmbed.exchange_rate) || 1;
    const headerCurrency = jeEmbed.currency_id as string;
    const { data: lines } = await supabase
      .schema("accounting")
      .from("journal_entry_lines")
      .select(
        "account_id, cost_center_id, debit_amount, credit_amount, base_debit_amount, base_credit_amount, currency_id, exchange_rate, description",
      )
      .eq("journal_entry_id", (voucher as unknown as { journal_entry_id: string }).journal_entry_id)
      .order("line_no");
    mcjLines = (lines ?? []).map((l) => {
      const isDebit = Number(l.debit_amount) > 0 || Number(l.base_debit_amount) > 0;
      const base = Number(isDebit ? l.base_debit_amount : l.base_credit_amount) || 0;
      const own = (l.currency_id as string) !== headerCurrency;
      return {
        costCenterId: (l.cost_center_id as string | null) ?? "",
        accountId: l.account_id as string,
        side: isDebit ? ("debit" as const) : ("credit" as const),
        amount: Math.round((base / headerRate) * 100) / 100,
        accountRate: own ? Number(l.exchange_rate) || undefined : undefined,
        accountAmount: own ? Number(isDebit ? l.debit_amount : l.credit_amount) || undefined : undefined,
        remarks: (l.description as string | null) ?? "",
      };
    });
  }

  const jeCurrency = jeEmbed?.currency_id ?? "";
  const jeExchangeRate = jeEmbed?.exchange_rate ?? 1;

  // The Receipt, Payment and PDC vouchers are header + line documents: load
  // their cost centres, conversion-rate-carrying currencies, and their own lines.
  // The tags an expense line can be filed under. Its own query: the master is
  // small, and a voucher that is not an expense simply ignores it.
  const isExpense = voucherType === "expense_voucher";
  const { data: tagRows } = isExpense
    ? await supabase
        .schema("core")
        .from("tags")
        .select("id, name")
        .eq("company_id", companyId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("name")
    : { data: [] as { id: string; name: string }[] };
  const tagOptions = (tagRows ?? []).map((t) => ({ id: t.id as string, name: t.name as string }));

  // The same restriction the new-voucher form applies: an expense line belongs
  // under the KHI EXPENSE group. A line already holding some other account
  // keeps it — the form never blanks a field it no longer offers.
  const { data: khiChart } = isExpense
    ? await supabase
        .schema("accounting")
        .from("chart_of_accounts")
        .select("id, parent_id, account_name")
        .eq("company_id", companyId)
    : { data: [] as { id: string; parent_id: string | null; account_name: string | null }[] };
  const khiExpenseIds = resolveExpenseKhiAccounts((khiChart ?? []) as ChartAccountRow[]).expenseIds;
  const khiExpenseAccountIds = accountOptions.map((a) => a.id).filter((id) => khiExpenseIds.has(id));

  const HEADER_DOC_LINES: Record<string, string> = {
    receipt_voucher: "receipt_voucher_lines",
    payment_voucher: "payment_voucher_lines",
    pdc_payment_voucher: "pdc_payment_voucher_lines",
    pdc_receipt_voucher: "pdc_receipt_voucher_lines",
  };
  const isHeaderDoc = voucherType in HEADER_DOC_LINES;
  const isOpeningBalance = voucherType === "opening_balance_voucher";
  let docCostCenters: { id: string; name: string }[] = [];
  let docCurrencies: { id: string; code: string; rate: number }[] = [];
  type DocAllocation = { invoiceId: string; source: "rental" | "jv"; country: "UAE" | "PK"; amount: number };
  let docLines: {
    accountId: string;
    amount: number;
    rentMonth: string;
    remarks: string;
    // PDC lines only — a PDC voucher's cheques live on its lines.
    chequeNo: string;
    chequeDate: string;
    dueDate: string;
    allocations?: DocAllocation[];
  }[] = [];
  let obLines: { accountId: string; debit: number; credit: number; remarks: string }[] = [];
  if (isHeaderDoc || isOpeningBalance || isMultiLine || isJvMaintenance || isMultiCurrencyJournal || isExpense) {
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: ccs }, rates] = await Promise.all([
      supabase
        .schema("accounting")
        .from("cost_centers")
        .select("id, name")
        .eq("company_id", companyId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("name"),
      Promise.all(
        ((companyCurrencies as unknown as RawCurrency[]) ?? [])
          .filter((cc) => cc.currencies)
          .map(async (cc) => {
            const { data: rate } = await supabase.schema("core").rpc("fn_exchange_rate_to_base", {
              p_company_id: companyId,
              p_currency_id: cc.currencies!.id,
              p_as_of_date: today,
            });
            return { id: cc.currencies!.id, code: cc.currencies!.code, rate: (rate as number | null) ?? 1 };
          }),
      ),
    ]);
    docCostCenters = ccs ?? [];
    docCurrencies = rates;
  }
  let expenseLines: {
    accountId: string;
    costCenterId: string;
    tagId: string;
    amount: number;
    remarks: string;
  }[] = [];
  if (isExpense) {
    const { data: elines } = await supabase
      .schema("accounting")
      .from("expense_voucher_lines")
      .select("account_id, cost_center_id, tag_id, amount, remarks")
      .eq("voucher_id", id)
      .order("line_no");
    expenseLines = (elines ?? []).map((l) => ({
      accountId: l.account_id as string,
      costCenterId: (l.cost_center_id as string | null) ?? "",
      tagId: (l.tag_id as string | null) ?? "",
      amount: Number(l.amount),
      remarks: (l.remarks as string | null) ?? "",
    }));
  }

  if (isHeaderDoc) {
    const { data: dlines } = await supabase
      .schema("accounting")
      .from(HEADER_DOC_LINES[voucherType])
      .select("*")
      .eq("voucher_id", id)
      .order("line_no");
    const lineIds = (dlines ?? []).map((l) => l.id as string);
    docLines = (dlines ?? []).map((l) => {
      const row = l as unknown as Record<string, unknown>;
      return {
        accountId: row.account_id as string,
        amount: row.amount as number,
        rentMonth: (row.rent_month as string | null) ?? "",
        remarks: (row.remarks as string | null) ?? "",
        chequeNo: (row.cheque_no as string | null) ?? "",
        chequeDate: (row.cheque_date as string | null) ?? "",
        dueDate: (row.due_date as string | null) ?? "",
        allocations: [] as DocAllocation[],
      };
    });
    // Round-trip existing bill adjustments (receipt & payment), keyed by line id.
    const byLine = new Map<string, DocAllocation[]>();
    const pushAlloc = (key: string, a: DocAllocation) => {
      const list = byLine.get(key) ?? [];
      list.push(a);
      byLine.set(key, list);
    };
    if (voucherType === "receipt_voucher") {
      const { data: allocs } = await supabase
        .schema("rental")
        .from("receipt_invoice_allocations")
        .select("receipt_line_id, country, uae_invoice_id, pk_invoice_id, amount")
        .eq("receipt_voucher_id", id);
      for (const a of allocs ?? []) {
        const key = a.receipt_line_id as string | null;
        const invoiceId = (a.uae_invoice_id ?? a.pk_invoice_id) as string | null;
        if (!key || !invoiceId) continue;
        pushAlloc(key, { invoiceId, source: "rental", country: a.country as "UAE" | "PK", amount: Number(a.amount) });
      }
    } else if (voucherType === "payment_voucher") {
      const { data: allocs } = await supabase
        .schema("rental")
        .from("payment_invoice_expenses")
        .select("payment_line_id, country, uae_invoice_id, pk_invoice_id, amount")
        .eq("payment_voucher_id", id);
      for (const a of allocs ?? []) {
        const key = a.payment_line_id as string | null;
        const invoiceId = (a.uae_invoice_id ?? a.pk_invoice_id) as string | null;
        if (!key || !invoiceId) continue;
        pushAlloc(key, { invoiceId, source: "rental", country: a.country as "UAE" | "PK", amount: Number(a.amount) });
      }
    } else if (voucherType === "pdc_receipt_voucher") {
      const { data: allocs } = await supabase
        .schema("rental")
        .from("receipt_invoice_allocations")
        .select("pdc_receipt_line_id, country, uae_invoice_id, pk_invoice_id, amount")
        .eq("pdc_receipt_voucher_id", id);
      for (const a of allocs ?? []) {
        const key = a.pdc_receipt_line_id as string | null;
        const invoiceId = (a.uae_invoice_id ?? a.pk_invoice_id) as string | null;
        if (!key || !invoiceId) continue;
        pushAlloc(key, { invoiceId, source: "rental", country: a.country as "UAE" | "PK", amount: Number(a.amount) });
      }
    }
    // JV open-item settlements (receipt & payment), keyed by their voucher line.
    if (voucherType === "receipt_voucher" || voucherType === "payment_voucher") {
      const lineCol = voucherType === "receipt_voucher" ? "receipt_line_id" : "payment_line_id";
      const voucherCol = voucherType === "receipt_voucher" ? "receipt_voucher_id" : "payment_voucher_id";
      const { data: settles } = await supabase
        .schema("accounting")
        .from("jv_open_item_settlements")
        .select(`journal_line_id, ${lineCol}, amount`)
        .eq(voucherCol, id);
      for (const s of settles ?? []) {
        const key = (s as Record<string, unknown>)[lineCol] as string | null;
        const journalLineId = s.journal_line_id as string | null;
        if (!key || !journalLineId) continue;
        pushAlloc(key, { invoiceId: journalLineId, source: "jv", country: "PK", amount: Number(s.amount) });
      }
    }
    if (byLine.size) {
      docLines = docLines.map((dl, i) => ({ ...dl, allocations: byLine.get(lineIds[i]) ?? [] }));
    }
  }
  if (isOpeningBalance) {
    const { data: obl } = await supabase
      .schema("accounting")
      .from("opening_balance_voucher_lines")
      .select("account_id, debit, credit, remarks")
      .eq("voucher_id", id)
      .order("line_no");
    obLines = (obl ?? []).map((l) => ({
      accountId: l.account_id,
      debit: l.debit,
      credit: l.credit,
      remarks: l.remarks ?? "",
    }));
  }

  // Outstanding rental bills a receipt/payment line can be adjusted against.
  let outstandingBills: {
    key?: string;
    id: string;
    source?: "rental" | "jv";
    country: "UAE" | "PK";
    accountId: string | null;
    reference: string;
    dueDate: string | null;
    billAmount: number;
  }[] = [];
  if (
    voucherType === "receipt_voucher" ||
    voucherType === "payment_voucher" ||
    voucherType === "pdc_receipt_voucher"
  ) {
    // A combined voucher is offered one bill per property per instalment, at the
    // date that instalment falls due — the same split the Rent Balance shows —
    // so settling what the report calls overdue settles exactly those months.
    outstandingBills = (await loadOutstandingRentBills(companyId)).map((b) => ({
      key: b.key,
      id: b.invoiceId,
      source: "rental" as const,
      country: b.country,
      accountId: b.accountId,
      reference: b.reference,
      dueDate: b.dueDate,
      billAmount: b.billAmount,
    }));
  }

  // Open Journal Voucher ledger items on a party account (receipt → debit side,
  // payment → credit side). The already-settled part of THIS voucher is added
  // back below so the amount stays editable.
  if (voucherType === "receipt_voucher" || voucherType === "payment_voucher") {
    const side = voucherType === "receipt_voucher" ? "debit" : "credit";
    const { data: jv } = await supabase
      .schema("accounting")
      .rpc("fn_open_jv_items", { p_side: side });
    const settleCol = voucherType === "receipt_voucher" ? "receipt_voucher_id" : "payment_voucher_id";
    const { data: mySettles } = await supabase
      .schema("accounting")
      .from("jv_open_item_settlements")
      .select("journal_line_id, amount")
      .eq(settleCol, id);
    const backByLine = new Map<string, number>();
    for (const s of mySettles ?? []) {
      const key = s.journal_line_id as string;
      backByLine.set(key, (backByLine.get(key) ?? 0) + Number(s.amount));
    }
    const jvBills = ((jv ?? []) as Array<Record<string, unknown>>)
      .map((r) => {
        const lineId = r.journal_line_id as string;
        const billAmount = Number(r.remaining) + (backByLine.get(lineId) ?? 0);
        return {
          id: lineId,
          source: "jv" as const,
          country: "PK" as const,
          accountId: (r.account_id as string | null) ?? null,
          reference: ["JV", (r.voucher_no as string | null) ?? "Draft", (r.narration as string | null) ?? ""]
            .filter(Boolean)
            .join(" · "),
          dueDate: (r.entry_date as string | null) ?? null,
          billAmount,
        };
      })
      .filter((b) => b.billAmount > 0);
    outstandingBills = [...outstandingBills, ...jvBills];
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Vouchers"
        title={`Edit ${VOUCHER_TYPE_LABELS[voucherType]}`}
        description={
          editableWhenPosted
            ? "Changes re-post to the ledger: the posted voucher is reversed and raised again."
            : "Update this voucher while it is unposted. A posted voucher of this type can't be edited."
        }
        backHref={`/accounting/vouchers/${voucherType}/${id}`}
      />

      {voucherType === "receipt_voucher" && (
        <ReceiptVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          outstandingBills={outstandingBills}
          voucherId={id}
          initialValues={{
            receiptDate: v.receipt_date as string,
            debitAccountId: v.debit_account_id as string,
            costCenterId: (v.cost_center_id as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: docLines.length ? docLines : [{ accountId: "", amount: 0, rentMonth: "", remarks: "" }],
          }}
        />
      )}
      {voucherType === "expense_voucher" && (
        <ExpenseVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          tags={tagOptions}
          expenseAccountIds={khiExpenseAccountIds}
          voucherId={id}
          initialValues={{
            expenseDate: v.expense_date as string,
            creditAccountId: v.credit_account_id as string,
            paidTo: (v.paid_to as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: expenseLines.length
              ? expenseLines
              : [{ accountId: "", costCenterId: "", tagId: "", amount: 0, remarks: "" }],
          }}
        />
      )}
      {voucherType === "payment_voucher" && (
        <PaymentVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          outstandingBills={outstandingBills}
          voucherId={id}
          initialValues={{
            paymentDate: v.payment_date as string,
            creditAccountId: v.credit_account_id as string,
            costCenterId: (v.cost_center_id as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: docLines.length
              ? docLines.map((l) => ({
                  accountId: l.accountId,
                  amount: l.amount,
                  remarks: l.remarks,
                  allocations: l.allocations ?? [],
                }))
              : [{ accountId: "", amount: 0, remarks: "" }],
          }}
        />
      )}
      {voucherType === "pdc_payment_voucher" && (
        <PdcPaymentVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          voucherId={id}
          initialValues={{
            voucherDate: v.voucher_date as string,
            payee: v.payee as string,
            creditAccountId: v.credit_account_id as string,
            costCenterId: (v.cost_center_id as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: docLines.length
              ? docLines
              : [
                  {
                    accountId: "",
                    chequeNo: "",
                    chequeDate: "",
                    dueDate: "",
                    amount: 0,
                    rentMonth: "",
                    remarks: "",
                  },
                ],
          }}
        />
      )}
      {voucherType === "pdc_receipt_voucher" && (
        <PdcReceiptVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          outstandingBills={outstandingBills}
          voucherId={id}
          initialValues={{
            voucherDate: v.voucher_date as string,
            payer: v.payer as string,
            debitAccountId: v.debit_account_id as string,
            costCenterId: (v.cost_center_id as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: docLines.length
              ? docLines.map((l) => ({
                  accountId: l.accountId,
                  chequeNo: l.chequeNo,
                  chequeDate: l.chequeDate,
                  dueDate: l.dueDate,
                  amount: l.amount,
                  rentMonth: l.rentMonth,
                  remarks: l.remarks,
                  allocations: l.allocations ?? [],
                }))
              : [
                  {
                    accountId: "",
                    chequeNo: "",
                    chequeDate: "",
                    dueDate: "",
                    amount: 0,
                    rentMonth: "",
                    remarks: "",
                    allocations: [],
                  },
                ],
          }}
        />
      )}
      {voucherType === "opening_balance_voucher" && (
        <OpeningBalanceVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          voucherId={id}
          initialValues={{
            asOfDate: v.as_of_date as string,
            contraAccountId: v.contra_account_id as string,
            costCenterId: (v.cost_center_id as string | null) ?? "",
            currencyId: v.currency_id as string,
            exchangeRate: v.exchange_rate as number,
            narration: (v.narration as string | null) ?? "",
            lines: obLines.length ? obLines : [{ accountId: "", debit: 0, credit: 0, remarks: "" }],
          }}
        />
      )}
      {voucherType === "journal_voucher" && (
        <JournalVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          voucherId={id}
          initialValues={{
            entryDate: v.entry_date as string,
            currencyId: jeCurrency,
            exchangeRate: jeExchangeRate,
            narration: (v.narration as string | null) ?? "",
            lines: journalLines.length
              ? journalLines
              : [{ costCenterId: "", debitAccountId: "", creditAccountId: "", amount: 0 }],
          }}
        />
      )}
      {voucherType === "jv_maintenance_voucher" && (
        <JvMaintenanceVoucherForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          voucherId={id}
          initialValues={{
            entryDate: v.entry_date as string,
            currencyId: jeCurrency,
            exchangeRate: jeExchangeRate,
            narration: (v.narration as string | null) ?? "",
            lines: jvMaintLines.length
              ? jvMaintLines
              : [
                  {
                    costCenterId: "",
                    debitAccountId: "",
                    creditAccountId: "",
                    amount: 0,
                    periodFrom: "",
                    periodTill: "",
                    remarks: "",
                  },
                ],
          }}
        />
      )}
      {voucherType === "cheque_return_voucher" && (
        <ChequeReturnVoucherForm
          pdcOptions={pdcOptions}
          accounts={accountOptions}
          voucherId={id}
          initialValues={{
            originalPdcType: v.original_pdc_type as "pdc_payment_voucher" | "pdc_receipt_voucher",
            originalPdcId: v.original_pdc_id as string,
            returnDate: v.return_date as string,
            returnReason: (v.return_reason as string | null) ?? "",
            penaltyAmount: (v.penalty_amount as number | null) ?? 0,
            penaltyAccountId: (v.penalty_account_id as string | null) ?? "",
          }}
        />
      )}
      {voucherType === "multi_currency_journal" && (
        <MultiCurrencyJournalForm
          accounts={accountOptions}
          currencies={docCurrencies}
          costCenters={docCostCenters}
          voucherId={id}
          initialValues={{
            entryDate: v.entry_date as string,
            currencyId: jeCurrency,
            exchangeRate: jeExchangeRate,
            narration: (v.narration as string | null) ?? "",
            lines: mcjLines.length
              ? mcjLines
              : [
                  { costCenterId: "", accountId: "", side: "debit", amount: 0, remarks: "" },
                  { costCenterId: "", accountId: "", side: "credit", amount: 0, remarks: "" },
                ],
          }}
        />
      )}
    </div>
  );
}
