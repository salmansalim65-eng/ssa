"use server";

import { revalidatePath } from "next/cache";

import { isCurrentUserAdmin, requirePermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { EDITABLE_STATUSES, ensureCanEditVoucher, getCurrentCompanyId, postVoucher, resubmitEditedVoucher, routeNewVoucher } from "@/lib/vouchers/engine";
import { multiCurrencyJournalSchema, type MultiCurrencyJournalInput } from "./schemas";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

const LIST_PATH = "/accounting/vouchers/multi_currency_journal";

type Supa = Awaited<ReturnType<typeof createClient>>;

/**
 * Expand the grid into journal_entry_lines.
 *
 * Base is ALWAYS the typed Amount times the voucher's rate — never worked back
 * from the account's own figures. That is what keeps the entry balanced: the
 * grid balances in one currency, so base balances too, and no rounding on a
 * third currency can push it out by a fil.
 *
 * The account's own currency changes only what the LINE is denominated in. A
 * party kept in AED on a rupee voucher is posted its AED, at the rate agreed
 * with it, against a base figure the voucher decided.
 */
function toEntryLineRows(
  jeId: string,
  data: MultiCurrencyJournalInput,
  currencyOfAccount: Map<string, string | null>,
) {
  return data.lines.map((l, index) => {
    const isDebit = l.side === "debit";
    const base = round2(l.amount * data.exchangeRate);

    const accountCurrency = currencyOfAccount.get(l.accountId) ?? null;
    const ownCurrency =
      accountCurrency && accountCurrency !== data.currencyId && Number(l.accountAmount) > 0 && Number(l.accountRate) > 0;

    const currencyId = ownCurrency ? (accountCurrency as string) : data.currencyId;
    const rate = ownCurrency ? Number(l.accountRate) : data.exchangeRate;
    const docAmount = ownCurrency ? round2(Number(l.accountAmount)) : l.amount;

    return {
      journal_entry_id: jeId,
      line_no: index + 1,
      account_id: l.accountId,
      cost_center_id: l.costCenterId || null,
      debit_amount: isDebit ? docAmount : 0,
      credit_amount: isDebit ? 0 : docAmount,
      currency_id: currencyId,
      exchange_rate: rate,
      base_debit_amount: isDebit ? base : 0,
      base_credit_amount: isDebit ? 0 : base,
      description: (l.remarks || null) as string | null,
    };
  });
}

/** Each named account's own currency, for the lines that are kept in one. */
async function currencyByAccount(supabase: Supa, companyId: string, accountIds: string[]) {
  const ids = [...new Set(accountIds)].filter(Boolean);
  if (ids.length === 0) return new Map<string, string | null>();
  const { data } = await supabase
    .schema("accounting")
    .from("chart_of_accounts")
    .select("id, currency_id")
    .eq("company_id", companyId)
    .in("id", ids);
  return new Map(((data ?? []) as { id: string; currency_id: string | null }[]).map((a) => [a.id, a.currency_id]));
}

export async function createMultiCurrencyJournal(
  input: MultiCurrencyJournalInput,
  options?: { autoPostIfAdmin?: boolean },
) {
  const parsed = multiCurrencyJournalSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  await requirePermission("multi_currency_journal", "create");
  const companyId = await getCurrentCompanyId();
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  const createdBy = user.user!.id;

  const voucherId = crypto.randomUUID();

  // The voucher's own currency and rate, on the header where they belong. A
  // line kept in its account's currency still says so on itself.
  const { data: je, error: jeError } = await supabase
    .schema("accounting")
    .from("journal_entries")
    .insert({
      company_id: companyId,
      entry_date: parsed.data.entryDate,
      voucher_type: "multi_currency_journal",
      voucher_id: voucherId,
      currency_id: parsed.data.currencyId,
      exchange_rate: parsed.data.exchangeRate,
      narration: parsed.data.narration || null,
      created_by: createdBy,
    })
    .select("id")
    .single();
  if (jeError || !je) return { error: jeError?.message ?? "Failed to create journal entry" };
  const jeId = je.id as string;

  const { error: linesError } = await supabase
    .schema("accounting")
    .from("journal_entry_lines")
    .insert(
      toEntryLineRows(
        jeId,
        parsed.data,
        await currencyByAccount(supabase, companyId, parsed.data.lines.map((l) => l.accountId)),
      ),
    );
  if (linesError) return { error: linesError.message };

  const { error: vErr } = await supabase.schema("accounting").from("multi_currency_journal_vouchers").insert({
    id: voucherId,
    company_id: companyId,
    journal_entry_id: jeId,
    entry_date: parsed.data.entryDate,
    narration: parsed.data.narration || null,
    created_by: createdBy,
  });
  if (vErr) return { error: vErr.message };

  revalidatePath(LIST_PATH);
  revalidatePath("/dashboard");
  // An admin's voucher posts on the spot; anyone else's goes straight to the
  // approver — no "Submit for approval" click in between.
  let routed: { warning?: string } = {};
  if (options?.autoPostIfAdmin !== false) {
    routed = await routeNewVoucher({
      companyId,
      voucherType: "multi_currency_journal",
      voucherId,
      journalEntryId: jeId,
      post: () => postMultiCurrencyJournal(voucherId, jeId),
    });
  }
  return { success: true, id: voucherId, warning: routed.warning };
}

export async function updateMultiCurrencyJournal(id: string, input: MultiCurrencyJournalInput) {
  const parsed = multiCurrencyJournalSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const companyId = await getCurrentCompanyId();
  const supabase = await createClient();

  const { data: v } = await supabase
    .schema("accounting")
    .from("multi_currency_journal_vouchers")
    .select("journal_entry_id")
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  if (!v) return { error: "Voucher not found" };

  const jeId = v.journal_entry_id as string;
  const { data: je } = await supabase
    .schema("accounting")
    .from("journal_entries")
    .select("status, created_by")
    .eq("id", jeId)
    .single();
  if (!je) return { error: "Voucher not found" };
  // The Edit permission, or your own voucher while it is unposted.
  const notAllowed = await ensureCanEditVoucher("multi_currency_journal", je);
  if (notAllowed) return { error: notAllowed };

  // A posted journal entry is immutable at the database level — posted entries
  // and their lines cannot be changed. Editing a POSTED multi-currency journal
  // therefore removes it outright and re-creates a replacement from the edited
  // values, re-posted with a new number. Same route the receipt, payment, PDC
  // and cheque-return vouchers take.
  if (je.status === "posted") {
    if (!(await isCurrentUserAdmin())) {
      return { error: "Only administrators can edit a posted multi-currency journal." };
    }
    const { error: delErr } = await supabase
      .schema("accounting")
      .rpc("fn_admin_delete_posted_voucher", { p_voucher_type: "multi_currency_journal", p_id: id });
    if (delErr) return { error: delErr.message };

    const created = await createMultiCurrencyJournal(parsed.data);
    if ("error" in created) return { error: created.error };

    revalidatePath(LIST_PATH);
    revalidatePath("/dashboard");
    return { success: true, id: created.id };
  }
  if (!EDITABLE_STATUSES.includes(je.status)) {
    return { error: "A posted voucher can no longer be edited" };
  }

  const { error: jeErr } = await supabase
    .schema("accounting")
    .from("journal_entries")
    .update({
      entry_date: parsed.data.entryDate,
      currency_id: parsed.data.currencyId,
      exchange_rate: parsed.data.exchangeRate,
      narration: parsed.data.narration || null,
    })
    .eq("id", jeId);
  if (jeErr) return { error: jeErr.message };

  const { error: delErr } = await supabase
    .schema("accounting")
    .from("journal_entry_lines")
    .delete()
    .eq("journal_entry_id", jeId);
  if (delErr) return { error: delErr.message };

  const { error: insErr } = await supabase
    .schema("accounting")
    .from("journal_entry_lines")
    .insert(
      toEntryLineRows(
        jeId,
        parsed.data,
        await currencyByAccount(supabase, companyId, parsed.data.lines.map((l) => l.accountId)),
      ),
    );
  if (insErr) return { error: insErr.message };

  const { error: vErr } = await supabase
    .schema("accounting")
    .from("multi_currency_journal_vouchers")
    .update({ entry_date: parsed.data.entryDate, narration: parsed.data.narration || null })
    .eq("id", id);
  if (vErr) return { error: vErr.message };

  // An edited voucher goes back to the approver: the workflow step is chosen by
  // amount, and a sent-back voucher is corrected precisely so it can return.
  await resubmitEditedVoucher({
    companyId,
    voucherType: "multi_currency_journal",
    voucherId: id,
    journalEntryId: jeId,
    previousStatus: je.status,
  });

  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${id}`);
  revalidatePath("/dashboard");
  return { success: true, id };
}

export async function postMultiCurrencyJournal(id: string, journalEntryId: string) {
  await requirePermission("multi_currency_journal", "post");
  const companyId = await getCurrentCompanyId();

  const result = await postVoucher({ companyId, voucherType: "multi_currency_journal", journalEntryId });
  if ("error" in result) return result;

  const supabase = await createClient();
  const { error } = await supabase
    .schema("accounting")
    .from("multi_currency_journal_vouchers")
    .update({ voucher_no: result.voucherNo })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath(LIST_PATH);
  revalidatePath("/dashboard");
  return { success: true, voucherNo: result.voucherNo };
}
