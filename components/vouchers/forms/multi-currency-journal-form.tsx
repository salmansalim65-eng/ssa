"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, FileTextIcon, ListPlusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccountCombobox, type AccountOption } from "@/components/vouchers/account-combobox";
import { CurrencySelect, type CurrencyOption } from "@/components/vouchers/currency-select";
import { DateInput } from "@/components/vouchers/date-input";
import { cn } from "@/lib/utils";
import { buildAccountCurrency } from "@/lib/vouchers/account-currency";
import { blankAmount, amountValue } from "@/lib/forms/amount";
import { accountAmountAgrees, accountAmountFor, accountRateFor, baseOf } from "@/lib/vouchers/own-currency";
import {
  createMultiCurrencyJournal,
  updateMultiCurrencyJournal,
} from "@/features/accounting/vouchers/multi-currency-journal/actions";
import {
  multiCurrencyJournalSchema,
  type MultiCurrencyJournalFormValues,
  type MultiCurrencyJournalInput,
} from "@/features/accounting/vouchers/multi-currency-journal/schemas";

export interface CostCenterOption {
  id: string;
  name: string;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function fmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/**
 * The multi-currency journal, written the way MBL writes one.
 *
 * It used to ask for a currency and a conversion on EVERY row, with a
 * cross-rate strip above the grid to work them out — so a two-line voucher
 * meant choosing two currencies, typing two rates, and balancing figures that
 * were never in the same money. It balanced in base, which is not a number
 * anybody is holding while they type.
 *
 * Now the voucher has one currency and one conversion, in the header, and
 * every Amount is in it. Balancing is debits equal credits, which is the
 * arithmetic the person already came with.
 *
 * The one thing genuinely multi-currency stays, and only where it is real: a
 * line whose ACCOUNT is kept in a third currency grows an A/c Rate and an A/c
 * Amount, and nothing else does. Those two columns do not appear at all until
 * some line needs them.
 */
export function MultiCurrencyJournalForm({
  accounts,
  currencies,
  costCenters,
  voucherId,
  initialValues,
}: {
  accounts: AccountOption[];
  currencies: CurrencyOption[];
  costCenters: CostCenterOption[];
  voucherId?: string;
  initialValues?: MultiCurrencyJournalFormValues;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const rateById = useMemo(() => new Map(currencies.map((c) => [c.id, c.rate ?? 1])), [currencies]);
  const codeById = useMemo(() => new Map(currencies.map((c) => [c.id, c.code])), [currencies]);
  // The base currency is the one that converts at 1. A line on an account kept
  // in base needs no second figure: base IS its own currency.
  const baseCurrencyId = useMemo(
    () => currencies.find((c) => (c.rate ?? 1) === 1)?.id ?? currencies[0]?.id ?? "",
    [currencies],
  );
  const currencyOf = useMemo(() => buildAccountCurrency(accounts, currencies), [accounts, currencies]);

  const blankLine = (side: "debit" | "credit") => ({
    costCenterId: "",
    accountId: "",
    side,
    amount: blankAmount,
    accountRate: blankAmount,
    accountAmount: blankAmount,
    remarks: "",
  });

  const form = useForm<MultiCurrencyJournalFormValues>({
    resolver: zodResolver(multiCurrencyJournalSchema),
    defaultValues:
      initialValues ?? {
        entryDate: today(),
        currencyId: currencies[0]?.id ?? "",
        exchangeRate: currencies[0]?.rate ?? 1,
        narration: "",
        lines: [blankLine("debit"), blankLine("credit")],
      },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "lines" });

  const lines = useWatch({ control: form.control, name: "lines" }) ?? [];
  const currencyId = useWatch({ control: form.control, name: "currencyId" });
  const exchangeRate = n(useWatch({ control: form.control, name: "exchangeRate" })) || 1;
  const voucherCode = codeById.get(currencyId ?? "") ?? "";

  /** The account's own currency, when it is neither the voucher's nor base. */
  const ownCurrencyOf = (accountId: string | undefined): string | null => {
    if (!accountId) return null;
    const own = currencyOf(accountId) ?? null;
    if (!own || own === currencyId || own === baseCurrencyId) return null;
    return own;
  };

  // The two extra columns stay off the screen entirely until a line needs them.
  const needsOwnCurrency = lines.some((l) => ownCurrencyOf(l?.accountId as string | undefined));

  const debit = round2(lines.filter((l) => l?.side === "debit").reduce((s, l) => s + n(l?.amount), 0));
  const credit = round2(lines.filter((l) => l?.side === "credit").reduce((s, l) => s + n(l?.amount), 0));
  const outBy = round2(debit - credit);

  function onSubmit(values: MultiCurrencyJournalFormValues) {
    setFormError(null);
    startTransition(async () => {
      const result = voucherId
        ? await updateMultiCurrencyJournal(voucherId, values as unknown as MultiCurrencyJournalInput)
        : await createMultiCurrencyJournal(values as unknown as MultiCurrencyJournalInput);
      if (result?.error) {
        setFormError(result.error);
        return;
      }
      const warning = result && "warning" in result ? (result.warning as string | undefined) : undefined;
      if (warning) toast.warning(warning, { duration: 12000 });
      else toast.success(voucherId ? "Voucher updated" : "Voucher saved");
      router.push("/accounting/vouchers/multi_currency_journal");
      router.refresh();
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <FormSection
          icon={FileTextIcon}
          title="Document information"
          description="One currency for the whole voucher; every amount below is in it."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <FormItem>
              <FormLabel>Document No.</FormLabel>
              <Input value="Auto" disabled readOnly />
            </FormItem>
            <FormField
              control={form.control}
              name="entryDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date</FormLabel>
                  <FormControl>
                    <DateInput {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="currencyId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currency</FormLabel>
                  <CurrencySelect
                    currencies={currencies}
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      form.setValue("exchangeRate", rateById.get(v) ?? 1, { shouldValidate: true });
                    }}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="exchangeRate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currency Conv.</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.000001" min="0" {...field} value={field.value as number} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="narration"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Narration</FormLabel>
                  <FormControl>
                    <Input placeholder="Optional" {...field} value={(field.value as string) ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </FormSection>

        <FormSection
          icon={ListPlusIcon}
          title="Journal lines"
          description={
            needsOwnCurrency
              ? "Each account on one side, in the voucher's currency. A/c Amount is what an account kept in its own currency actually receives."
              : "Each account on one side, in the voucher's currency. Debits must equal credits."
          }
          actions={
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => append(blankLine("debit"))}>
                <PlusIcon /> Add debit
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => append(blankLine("credit"))}>
                <PlusIcon /> Add credit
              </Button>
            </div>
          }
        >
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <thead>
                <tr className="border-b bg-muted/40 [&>th]:px-2 [&>th]:py-2 [&>th]:text-xs [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide [&>th]:text-muted-foreground">
                  <th className="w-10 text-left">SNO</th>
                  <th className="w-40 text-left">Cost center</th>
                  <th className="w-56 text-left">Account</th>
                  <th className="w-28 text-left">Dr / Cr</th>
                  <th className="w-32 text-right">Amount{voucherCode ? ` (${voucherCode})` : ""}</th>
                  {needsOwnCurrency && <th className="w-28 text-right">A/c Rate</th>}
                  {needsOwnCurrency && <th className="w-32 text-right">A/c Amount</th>}
                  <th className="text-left">Remarks</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {fields.map((field, index) => (
                  <LineRow
                    key={field.id}
                    index={index}
                    form={form}
                    accounts={accounts}
                    costCenters={costCenters}
                    ownCurrencyOf={ownCurrencyOf}
                    codeById={codeById}
                    rateById={rateById}
                    exchangeRate={exchangeRate}
                    showOwnCurrency={needsOwnCurrency}
                    canRemove={fields.length > 2}
                    onRemove={() => remove(index)}
                  />
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/30 [&>td]:px-2 [&>td]:py-2">
                  <td colSpan={4} className="text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Total
                  </td>
                  <td className="text-right font-mono text-sm font-semibold tabular-nums">
                    <div>Dr {fmt(debit)}</div>
                    <div>Cr {fmt(credit)}</div>
                  </td>
                  <td colSpan={needsOwnCurrency ? 4 : 2} className="text-right">
                    <span
                      className={cn(
                        "rounded px-2 py-1 font-mono text-sm font-semibold tabular-nums",
                        Math.abs(outBy) < 0.01
                          ? "bg-green-600/10 text-green-700 dark:text-green-400"
                          : "bg-destructive/10 text-destructive",
                      )}
                    >
                      {Math.abs(outBy) < 0.01 ? "Balanced" : `Out by ${fmt(Math.abs(outBy))}`}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {typeof form.formState.errors.lines?.message === "string" && (
            <p className="mt-2 text-sm text-destructive">{form.formState.errors.lines.message}</p>
          )}
        </FormSection>

        {formError && (
          <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
            {formError}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" asChild>
            <Link href="/accounting/vouchers/multi_currency_journal">Cancel</Link>
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : voucherId ? "Update voucher" : "Save voucher"}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/**
 * One row.
 *
 * The A/c pair is the only clever part, and it is deliberately not clever: the
 * line's base figure is Amount x the voucher's rate, so A/c Amount is that
 * divided by the A/c Rate, and the A/c Rate is that divided by the A/c Amount.
 * Whichever is typed, the other follows — and the rate arrives already filled
 * from the exchange table, so most of the time neither is touched.
 */
function LineRow({
  index,
  form,
  accounts,
  costCenters,
  ownCurrencyOf,
  codeById,
  rateById,
  exchangeRate,
  showOwnCurrency,
  canRemove,
  onRemove,
}: {
  index: number;
  form: ReturnType<typeof useForm<MultiCurrencyJournalFormValues>>;
  accounts: AccountOption[];
  costCenters: CostCenterOption[];
  ownCurrencyOf: (accountId: string | undefined) => string | null;
  codeById: Map<string, string>;
  rateById: Map<string, number>;
  exchangeRate: number;
  showOwnCurrency: boolean;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const line = useWatch({ control: form.control, name: `lines.${index}` });
  const ownCurrency = ownCurrencyOf(line?.accountId as string | undefined);
  const ownCode = ownCurrency ? (codeById.get(ownCurrency) ?? "") : "";
  const amount = n(line?.amount);
  const base = baseOf(amount, exchangeRate);

  // A line that has just been given a foreign account starts from the rate on
  // file, so the figure is right before anybody looks at it.
  useEffect(() => {
    if (!ownCurrency) return;
    if (n(line?.accountRate) > 0) return;
    const rate = rateById.get(ownCurrency) ?? 0;
    if (rate > 0) form.setValue(`lines.${index}.accountRate`, rate, { shouldValidate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownCurrency]);

  // Either figure works out the other, from the base this line is worth. An
  // amount that already agrees with the base is left exactly as typed: the
  // rate is the rounded half of the pair, so recomputing from it would move
  // the figure somebody entered by a fraction of a fils.
  useEffect(() => {
    if (!ownCurrency) return;
    const rate = n(line?.accountRate);
    if (rate <= 0 || base <= 0) return;
    if (accountAmountAgrees(base, rate, n(line?.accountAmount))) return;
    const derived = accountAmountFor(base, rate);
    if (Math.abs(derived - n(line?.accountAmount)) > 0.005) {
      form.setValue(`lines.${index}.accountAmount`, derived, { shouldValidate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownCurrency, base, line?.accountRate]);

  return (
    <tr className="border-b last:border-0 [&>td]:px-2 [&>td]:py-1.5">
      <td className="text-xs text-muted-foreground">{index + 1}</td>
      <td>
        <FormField
          control={form.control}
          name={`lines.${index}.costCenterId`}
          render={({ field }) => (
            <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
              <SelectTrigger className="h-8 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— None —</SelectItem>
                {costCenters.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </td>
      <td>
        <FormField
          control={form.control}
          name={`lines.${index}.accountId`}
          render={({ field }) => (
            <AccountCombobox accounts={accounts} value={field.value} onValueChange={field.onChange} />
          )}
        />
      </td>
      <td>
        <FormField
          control={form.control}
          name={`lines.${index}.side`}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger className="h-8 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="debit">Debit</SelectItem>
                <SelectItem value="credit">Credit</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
      </td>
      <td>
        <FormField
          control={form.control}
          name={`lines.${index}.amount`}
          render={({ field }) => (
            <Input
              className="h-8 text-right font-mono tabular-nums"
              inputMode="decimal"
              {...field}
              value={amountValue(field.value)}
            />
          )}
        />
      </td>
      {showOwnCurrency && (
        <td>
          {ownCurrency ? (
            <FormField
              control={form.control}
              name={`lines.${index}.accountRate`}
              render={({ field }) => (
                <Input
                  className="h-8 text-right font-mono tabular-nums"
                  inputMode="decimal"
                  {...field}
                  value={amountValue(field.value)}
                />
              )}
            />
          ) : (
            <span className="block text-right text-xs text-muted-foreground">—</span>
          )}
        </td>
      )}
      {showOwnCurrency && (
        <td>
          {ownCurrency ? (
            <FormField
              control={form.control}
              name={`lines.${index}.accountAmount`}
              render={({ field }) => (
                <div className="flex items-center justify-end gap-1">
                  <Input
                    className="h-8 text-right font-mono tabular-nums"
                    inputMode="decimal"
                    {...field}
                    value={amountValue(field.value)}
                    onChange={(e) => {
                      field.onChange(e);
                      // Typing the amount says what the rate must have been.
                      const typed = n(e.target.value);
                      const rate = accountRateFor(base, typed);
                      if (rate > 0) form.setValue(`lines.${index}.accountRate`, rate, { shouldValidate: false });
                    }}
                  />
                  <span className="w-9 shrink-0 text-xs text-muted-foreground">{ownCode}</span>
                </div>
              )}
            />
          ) : (
            <span className="block text-right text-xs text-muted-foreground">—</span>
          )}
        </td>
      )}
      <td>
        <FormField
          control={form.control}
          name={`lines.${index}.remarks`}
          render={({ field }) => (
            <Input className="h-8" placeholder="Optional" {...field} value={(field.value as string) ?? ""} />
          )}
        />
      </td>
      <td>
        {canRemove && (
          <Button type="button" size="icon" variant="ghost" className="size-7" onClick={onRemove}>
            <Trash2Icon className="size-3.5" />
          </Button>
        )}
      </td>
    </tr>
  );
}
