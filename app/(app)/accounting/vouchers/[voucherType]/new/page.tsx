import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { ChequeReturnVoucherForm, type ReturnablePdcOption } from "@/components/vouchers/forms/cheque-return-voucher-form";
import { JournalVoucherForm } from "@/components/vouchers/forms/journal-voucher-form";
import { JvMaintenanceVoucherForm } from "@/components/vouchers/forms/jv-maintenance-voucher-form";
import { MultiCurrencyJournalForm } from "@/components/vouchers/forms/multi-currency-journal-form";
import { OpeningBalanceVoucherForm } from "@/components/vouchers/forms/opening-balance-voucher-form";
import { ExpenseVoucherForm } from "@/components/vouchers/forms/expense-voucher-form";
import { PaymentVoucherForm } from "@/components/vouchers/forms/payment-voucher-form";
import { PdcPaymentVoucherForm } from "@/components/vouchers/forms/pdc-payment-voucher-form";
import { PdcReceiptVoucherForm } from "@/components/vouchers/forms/pdc-receipt-voucher-form";
import { ReceiptVoucherForm } from "@/components/vouchers/forms/receipt-voucher-form";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadOutstandingRentBills } from "@/lib/rental/outstanding-bills";
import { toAccountOptions, type RawAccountRow } from "@/lib/vouchers/account-currency";
import { mapVoucherCurrencies, type RawCompanyCurrency } from "@/lib/vouchers/currencies";
import { resolveExpenseKhiAccounts, type ChartAccountRow } from "@/lib/accounting/expense-khi";
import {
  resolveServiceChargeAccounts,
  type ServiceChargeProperty,
} from "@/lib/assets/service-charges";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";
import { isPhase5VoucherType, VOUCHER_TYPE_LABELS } from "@/lib/vouchers/meta";
import { isJournalTabType, VoucherTypeTabs } from "@/components/vouchers/voucher-type-tabs";
import { VoucherToolbar } from "@/components/vouchers/voucher-toolbar";

export default async function NewVoucherPage({
  params,
}: {
  params: Promise<{ voucherType: string }>;
}) {
  const { voucherType } = await params;
  if (!isPhase5VoucherType(voucherType)) notFound();

  const canCreate = await hasPermission(voucherType, "create");
  if (!canCreate) redirect(`/accounting/vouchers/${voucherType}`);

  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  const isExpense = voucherType === "expense_voucher";
  const [
    { data: accounts },
    { data: companyCurrencies },
    { data: costCenters },
    { data: tagRows },
    { data: khiChart },
  ] = await Promise.all([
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
      .select("is_base_currency, currencies:currency_id(id, code)")
      .eq("company_id", companyId)
      .eq("is_active", true),
    supabase
      .schema("accounting")
      .from("cost_centers")
      .select("id, name, asset_id")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("name"),
    // The tags an expense line can be filed under. Its own query: the master is
    // small, and a voucher that is not an expense simply ignores it.
    isExpense
      ? supabase
          .schema("core")
          .from("tags")
          .select("id, name")
          .eq("company_id", companyId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .order("name")
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    // Which chart accounts the Expense Voucher is allowed to touch: the float
    // bank on the header, the KHI EXPENSE group's children on the lines. Groups
    // are not postable, so the group node itself is dropped — only accounts the
    // picker already offers survive.
    isExpense
      ? supabase
          .schema("accounting")
          .from("chart_of_accounts")
          .select("id, parent_id, account_name")
          .eq("company_id", companyId)
      : Promise.resolve({
          data: [] as { id: string; parent_id: string | null; account_name: string | null }[],
        }),
  ]);

  const accountOptions = toAccountOptions(accounts as RawAccountRow[] | null);

  // Enrich cost centres with the JV Service Charges auto-fill amount: the linked
  // asset's Service Charges Amount (UAE) or Property Tax (Pakistan).
  const ccAssetIds = [
    ...new Set((costCenters ?? []).map((c) => c.asset_id as string | null).filter(Boolean)),
  ] as string[];
  const today = new Date().toISOString().slice(0, 10);
  // Two second-round fetches that only look like they belong in sequence: the
  // assets depend on the cost centres, the rates on the currencies, and neither
  // on the other — so they wait together rather than one after the other.
  const [{ data: chargeAssets }, currencyOptions] = await Promise.all([
    ccAssetIds.length
      ? supabase
          .schema("assets")
          .from("assets")
          .select(
            "id, asset_name, country, area_sqft, service_charges_rate, service_charges_amount, service_charges_paid_to, property_tax",
          )
          .in("id", ccAssetIds)
      : Promise.resolve({ data: [] }),
    // Options are ordered base-currency-first so each voucher form defaults its
    // currency to the system base currency (dynamic — see mapVoucherCurrencies).
    mapVoucherCurrencies(companyId, today, companyCurrencies as unknown as RawCompanyCurrency[]),
  ]);
  const chargeByAsset = new Map(
    (chargeAssets ?? []).map((a) => [
      a.id as string,
      a.country === "AE"
        ? Number(a.service_charges_amount ?? 0)
        : a.country === "PK"
          ? Number(a.property_tax ?? 0)
          : 0,
    ]),
  );
  const costCenterOptions = (costCenters ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    chargeAmount: c.asset_id ? chargeByAsset.get(c.asset_id as string) ?? 0 : 0,
  }));
  // JV Service Charges can raise a whole quarter at once: every Dubai property
  // with a cost centre, a rate and an unsettled quarter. The charge is a
  // quarter of the year's, and the two accounts it posts to are resolved by
  // name so a rename points them somewhere else without a code change.
  const costCentreByAsset = new Map(
    (costCenters ?? [])
      .filter((c) => c.asset_id)
      .map((c) => [c.asset_id as string, c.id as string]),
  );
  const serviceChargeProperties: ServiceChargeProperty[] = (
    (chargeAssets ?? []) as {
      id: string;
      asset_name: string | null;
      country: string | null;
      area_sqft: number | null;
      service_charges_rate: number | null;
      service_charges_paid_to: string | null;
    }[]
  )
    .filter((a) => a.country === "AE")
    .map((a) => ({
      assetId: a.id,
      assetName: a.asset_name ?? "",
      costCenterId: costCentreByAsset.get(a.id) ?? null,
      areaSqft: Number(a.area_sqft ?? 0),
      ratePerSqft: Number(a.service_charges_rate ?? 0),
      paidTo: a.service_charges_paid_to,
    }))
    .sort((a, b) => a.assetName.localeCompare(b.assetName));
  const serviceChargeAccounts = resolveServiceChargeAccounts(
    (accounts ?? []) as { id: string; account_name: string | null }[],
  );

  const tagOptions = (tagRows ?? []).map((t) => ({ id: t.id as string, name: t.name as string }));
  const khi = resolveExpenseKhiAccounts((khiChart ?? []) as ChartAccountRow[]);
  const khiExpenseAccountIds = accountOptions
    .map((a) => a.id)
    .filter((id) => khi.expenseIds.has(id));

  // Outstanding rental bills a receipt/payment line can be adjusted against,
  // grouped by the party (tenant) account so the dialog shows only that account.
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

  // Open Journal Voucher ledger items on a party account — a receipt settles its
  // debit side (receivable), a payment its credit side (payable).
  if (voucherType === "receipt_voucher" || voucherType === "payment_voucher") {
    const side = voucherType === "receipt_voucher" ? "debit" : "credit";
    const { data: jv } = await supabase
      .schema("accounting")
      .rpc("fn_open_jv_items", { p_side: side });
    const jvBills = ((jv ?? []) as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.journal_line_id as string,
        source: "jv" as const,
        country: "PK" as const,
        accountId: (r.account_id as string | null) ?? null,
        reference: ["JV", (r.voucher_no as string | null) ?? "Draft", (r.narration as string | null) ?? ""]
          .filter(Boolean)
          .join(" · "),
        dueDate: (r.entry_date as string | null) ?? null,
        billAmount: Number(r.remaining),
      }))
      .filter((b) => b.billAmount > 0);
    outstandingBills = [...outstandingBills, ...jvBills];
  }

  let extra: { pdcOptions?: ReturnablePdcOption[] } = {};

  if (voucherType === "cheque_return_voucher") {
    const [{ data: pdcPayments }, { data: pdcReceipts }] = await Promise.all([
      supabase
        .schema("accounting")
        .from("pdc_payment_vouchers")
        .select("id, cheque_no, payee")
        .eq("company_id", companyId)
        .eq("pdc_status", "pending"),
      supabase
        .schema("accounting")
        .from("pdc_receipt_vouchers")
        .select("id, cheque_no, payer")
        .eq("company_id", companyId)
        .eq("pdc_status", "pending"),
    ]);
    extra = {
      pdcOptions: [
        ...(pdcPayments ?? []).map((p) => ({
          id: p.id,
          type: "pdc_payment_voucher" as const,
          label: `Payment — ${p.cheque_no} (${p.payee})`,
        })),
        ...(pdcReceipts ?? []).map((p) => ({
          id: p.id,
          type: "pdc_receipt_voucher" as const,
          label: `Receipt — ${p.cheque_no} (${p.payer})`,
        })),
      ],
    };
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Vouchers"
        title={`New ${VOUCHER_TYPE_LABELS[voucherType]}`}
        description="Fill in the header details and entry lines, then save as a draft."
        backHref="/dashboard"
      />

      <VoucherToolbar voucherType={voucherType} companyId={companyId} canCreate={canCreate} />

      {isJournalTabType(voucherType) && <VoucherTypeTabs active={voucherType} mode="new" />}

      {voucherType === "receipt_voucher" && (
        <ReceiptVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
          outstandingBills={outstandingBills}
        />
      )}
      {voucherType === "expense_voucher" && (
        <ExpenseVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          tags={tagOptions}
          defaultCreditAccountId={khi.bankId}
          expenseAccountIds={khiExpenseAccountIds}
        />
      )}
      {voucherType === "payment_voucher" && (
        <PaymentVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
          outstandingBills={outstandingBills}
        />
      )}
      {voucherType === "pdc_payment_voucher" && (
        <PdcPaymentVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
        />
      )}
      {voucherType === "pdc_receipt_voucher" && (
        <PdcReceiptVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
          outstandingBills={outstandingBills}
        />
      )}
      {voucherType === "opening_balance_voucher" && (
        <OpeningBalanceVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
        />
      )}
      {voucherType === "journal_voucher" && (
        <JournalVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
        />
      )}
      {voucherType === "jv_maintenance_voucher" && (
        <JvMaintenanceVoucherForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
          serviceChargeProperties={serviceChargeProperties}
          serviceChargeExpenseAccountId={serviceChargeAccounts.expenseId}
          serviceChargeProvisionAccountId={serviceChargeAccounts.provisionId}
        />
      )}
      {voucherType === "multi_currency_journal" && (
        <MultiCurrencyJournalForm
          accounts={accountOptions}
          currencies={currencyOptions}
          costCenters={costCenterOptions}
        />
      )}
      {voucherType === "cheque_return_voucher" && (
        <ChequeReturnVoucherForm pdcOptions={extra.pdcOptions ?? []} accounts={accountOptions} />
      )}
    </div>
  );
}
