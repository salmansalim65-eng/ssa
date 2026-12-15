"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, CalendarRangeIcon, FileTextIcon, ListPlusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AccountCombobox, type AccountOption } from "@/components/vouchers/account-combobox";
import { CurrencySelect, type CurrencyOption } from "@/components/vouchers/currency-select";
import { DateInput } from "@/components/vouchers/date-input";
import {
  accountsForCurrency,
  buildAccountCostCentre,
  buildAccountCurrency,
} from "@/lib/vouchers/account-currency";
import { blankAmount, amountValue } from "@/lib/forms/amount";
import {
  firstUnsettledQuarter,
  generateQuarterLines,
  quarterLabel,
  QUARTERS,
  type Quarter,
  type ServiceChargeProperty,
} from "@/lib/assets/service-charges";
import {
  createJvMaintenanceVoucher,
  updateJvMaintenanceVoucher,
} from "@/features/accounting/vouchers/jv-maintenance/actions";
import {
  jvMaintenanceVoucherSchema,
  type JvMaintenanceVoucherFormValues,
  type JvMaintenanceVoucherInput,
} from "@/features/accounting/vouchers/jv-maintenance/schemas";

export interface CostCenterOption {
  id: string;
  name: string;
  /** Auto-fill amount for a line: the asset's Service Charges Amount (UAE) or
   *  Property Tax (Pakistan). */
  chargeAmount?: number;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function emptyLine() {
  return {
    costCenterId: "",
    debitAccountId: "",
    creditAccountId: "",
    amount: blankAmount,
    periodFrom: "",
    periodTill: "",
    remarks: "",
  };
}

export function JvMaintenanceVoucherForm({
  accounts,
  currencies,
  costCenters,
  voucherId,
  initialValues,
  serviceChargeProperties,
  serviceChargeExpenseAccountId,
  serviceChargeProvisionAccountId,
}: {
  accounts: AccountOption[];
  currencies: CurrencyOption[];
  costCenters: CostCenterOption[];
  voucherId?: string;
  initialValues?: JvMaintenanceVoucherFormValues;
  /** Dubai properties a whole quarter can be raised for. Absent when editing. */
  serviceChargeProperties?: ServiceChargeProperty[];
  serviceChargeExpenseAccountId?: string | null;
  serviceChargeProvisionAccountId?: string | null;
}) {
  const router = useRouter();
  const isEdit = !!voucherId;
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<JvMaintenanceVoucherFormValues, unknown, JvMaintenanceVoucherInput>({
    resolver: zodResolver(jvMaintenanceVoucherSchema),
    defaultValues: initialValues ?? {
      entryDate: today(),
      currencyId: currencies[0]?.id ?? "",
      exchangeRate: currencies[0]?.rate ?? 1,
      narration: "",
      lines: [emptyLine()],
    },
  });

  const rateById = new Map(currencies.map((c) => [c.id, c.rate ?? 1] as const));

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "lines" });

  // Raising a quarter for every Dubai property, rather than nine rows by hand.
  // The quarter offered is the first one nothing has been settled to — the
  // agent paid Dubai's charges to the end of 2026, so that is Q1 2027 — and a
  // property already settled past the chosen quarter is left out with a reason
  // rather than silently charged twice.
  const canGenerate =
    !isEdit &&
    (serviceChargeProperties?.length ?? 0) > 0 &&
    !!serviceChargeExpenseAccountId &&
    !!serviceChargeProvisionAccountId;
  const settledTo = (serviceChargeProperties ?? [])
    .map((p) => p.paidTo)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1) ?? null;
  const suggested = firstUnsettledQuarter(settledTo);
  const [genYear, setGenYear] = useState(suggested.year);
  const [genQuarter, setGenQuarter] = useState<Quarter>(suggested.quarter);
  const [genNote, setGenNote] = useState<string | null>(null);

  function generateQuarter() {
    const { lines, skipped } = generateQuarterLines(serviceChargeProperties ?? [], genYear, genQuarter);
    if (lines.length === 0) {
      setGenNote(null);
      toast.error(
        skipped.length > 0
          ? `Nothing to raise for ${quarterLabel(genYear, genQuarter)} — ${skipped[0].reason}.`
          : `Nothing to raise for ${quarterLabel(genYear, genQuarter)}.`,
      );
      return;
    }
    const period = { from: lines[0].periodFrom, till: lines[0].periodTill };
    form.setValue(
      "lines",
      lines.map((l) => ({
        costCenterId: l.costCenterId,
        debitAccountId: serviceChargeExpenseAccountId!,
        creditAccountId: serviceChargeProvisionAccountId!,
        amount: l.amount,
        periodFrom: l.periodFrom,
        periodTill: l.periodTill,
        remarks: l.remarks,
      })),
      { shouldValidate: true },
    );
    if (!form.getValues("narration")) {
      form.setValue("narration", `Dubai service charges — ${quarterLabel(genYear, genQuarter)}`);
    }
    // The entry is dated the first day of the quarter it charges for, which is
    // when the association raises its own invoice.
    form.setValue("entryDate", period.from, { shouldValidate: true });
    applyAccountCurrency(serviceChargeExpenseAccountId!);
    setGenNote(
      skipped.length > 0
        ? `${lines.length} raised. Left out: ${skipped.map((x) => `${x.assetName} (${x.reason})`).join(", ")}.`
        : `${lines.length} properties raised for ${quarterLabel(genYear, genQuarter)}.`,
    );
    toast.success(`${quarterLabel(genYear, genQuarter)} raised — check each line against the invoice.`);
  }

  const watchedLines = useWatch({ control: form.control, name: "lines" });
  const currencyId = useWatch({ control: form.control, name: "currencyId" });
  const total = (watchedLines ?? []).reduce((sum, l) => sum + (Number(l?.amount) || 0), 0);
  const currencyCode = currencies.find((c) => c.id === currencyId)?.code ?? "";

  // An account carries its own currency, so the first one picked sets the
  // voucher's: choose MEEZAN BANK and the voucher becomes PKR. From then on the
  // voucher is anchored and every account picker offers only that currency's
  // accounts (plus the currency-less ones, e.g. CAPITAL), so a voucher can't mix
  // a PKR account with an AED one.
  const currencyOf = useMemo(() => buildAccountCurrency(accounts, currencies), [accounts, currencies]);
  const costCentreOf = useMemo(() => buildAccountCostCentre(accounts), [accounts]);
  function applyAccountCurrency(accountId: string) {
    const cur = currencyOf(accountId);
    if (!cur || !rateById.has(cur)) return;
    form.setValue("currencyId", cur, { shouldValidate: true });
    form.setValue("exchangeRate", rateById.get(cur) ?? 1, { shouldValidate: true });
  }
  /**
   * A journal line names both sides, so its cost centre follows whichever of the
   * two accounts declares one — the debit side first, since that is the account
   * the entry is usually raised against. A cost centre already chosen on the
   * line is left alone.
   */
  function applyLineCostCentre(index: number, debitId?: string, creditId?: string) {
    const cc = costCentreOf(debitId) ?? costCentreOf(creditId);
    if (!cc || form.getValues(`lines.${index}.costCenterId`)) return;
    form.setValue(`lines.${index}.costCenterId`, cc, { shouldValidate: true });
  }
  const anchored = (watchedLines ?? []).some(
    (l) => !!currencyOf(l?.debitAccountId) || !!currencyOf(l?.creditAccountId),
  );
  /** The accounts a picker may offer; `value` is its own, never filtered away. */
  const accountsFor = (value?: string) =>
    anchored ? accountsForCurrency(accounts, currencyId, currencyOf, value) : accounts;

  function onSubmit(values: JvMaintenanceVoucherInput) {
    setFormError(null);
    startTransition(async () => {
      const result = isEdit
        ? await updateJvMaintenanceVoucher(voucherId!, values)
        : await createJvMaintenanceVoucher(values);
      if (result?.error) {
        setFormError(result.error);
        return;
      }
      toast.success(isEdit ? "JV service charges updated" : "JV service charges created");
      const warning = (result as { warning?: string } | undefined)?.warning;
      if (warning) toast.warning(warning, { duration: 10_000 });
      router.push(`/accounting/vouchers/jv_maintenance_voucher/${result.id ?? voucherId}`);
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        {/* Document header */}
        <FormSection
          title="Document information"
          description="Header details for this JV service charges voucher."
          icon={FileTextIcon}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                <FormItem className="sm:col-span-2 lg:col-span-3">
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

        {/* Line entries */}
        {canGenerate && (
          <FormSection
            title="Raise a quarter"
            description="Fills one line per Dubai property from its own rate — a quarter of the year's charge. Check each against the association's invoice before posting; the figure they billed wins."
            icon={CalendarRangeIcon}
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid gap-1.5">
                <FormLabel>Year</FormLabel>
                <Input
                  type="number"
                  className="w-28"
                  value={genYear}
                  onChange={(e) => setGenYear(Number(e.target.value) || suggested.year)}
                />
              </div>
              <div className="grid gap-1.5">
                <FormLabel>Quarter</FormLabel>
                <Select value={String(genQuarter)} onValueChange={(v) => setGenQuarter(Number(v) as Quarter)}>
                  <SelectTrigger className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUARTERS.map((q) => (
                      <SelectItem key={q} value={String(q)}>
                        {quarterLabel(genYear, q)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="button" variant="outline" onClick={generateQuarter}>
                <ListPlusIcon /> Raise {quarterLabel(genYear, genQuarter)}
              </Button>
              {settledTo && (
                <p className="text-xs text-muted-foreground">
                  Paid by the agent to <span className="font-medium text-foreground">{settledTo}</span> — quarters
                  ending on or before it are not raised again.
                </p>
              )}
            </div>
            {genNote && <p className="mt-2 text-xs text-muted-foreground">{genNote}</p>}
          </FormSection>
        )}

        <FormSection
          title="Service charge entries"
          description="Each row posts a balanced debit / credit pair for the given amount."
          icon={ListPlusIcon}
          contentClassName="p-0"
          actions={
            <Button type="button" variant="outline" size="sm" onClick={() => append(emptyLine())}>
              <PlusIcon /> Add entry
            </Button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1300px] text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
                  <th className="w-10">Sno</th>
                  <th className="min-w-[180px]">Cost Center</th>
                  <th className="min-w-[240px]">Debit Account</th>
                  <th className="min-w-[240px]">Credit Account</th>
                  <th className="w-40 text-right">Amount</th>
                  <th className="min-w-[150px]">Period From</th>
                  <th className="min-w-[150px]">Period Till</th>
                  <th className="min-w-[180px]">Remarks</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {fields.map((line, index) => (
                  <tr key={line.id} className="border-b align-top last:border-0 [&_td]:px-3 [&_td]:py-2">
                    <td className="pt-4 text-muted-foreground tabular-nums">{index + 1}</td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.costCenterId`}
                        render={({ field }) => (
                          <FormItem>
                            <Select
                              value={field.value ? field.value : "none"}
                              onValueChange={(v) => {
                                const id = v === "none" ? "" : v;
                                field.onChange(id);
                                // Auto-fill the line amount from the selected
                                // cost centre's asset charge (service charges /
                                // property tax), when it has one.
                                const cc = costCenters.find((c) => c.id === id);
                                if (cc?.chargeAmount && cc.chargeAmount > 0) {
                                  form.setValue(`lines.${index}.amount`, cc.chargeAmount, {
                                    shouldValidate: true,
                                  });
                                }
                              }}
                            >
                              <FormControl>
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="None" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="none">— None —</SelectItem>
                                {costCenters.map((c) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.debitAccountId`}
                        render={({ field }) => (
                          <FormItem>
                            <AccountCombobox
                              accounts={accountsFor(field.value)}
                              value={field.value}
                              onValueChange={(v) => {
                                field.onChange(v);
                                applyAccountCurrency(v);
                                applyLineCostCentre(index, v, watchedLines?.[index]?.creditAccountId);
                              }}
                            />
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.creditAccountId`}
                        render={({ field }) => (
                          <FormItem>
                            <AccountCombobox
                              accounts={accountsFor(field.value)}
                              value={field.value}
                              onValueChange={(v) => {
                                field.onChange(v);
                                applyAccountCurrency(v);
                                applyLineCostCentre(index, watchedLines?.[index]?.debitAccountId, v);
                              }}
                            />
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.amount`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                className="text-right tabular-nums"
                                {...field}
                                value={amountValue(field.value)}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.periodFrom`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <DateInput {...field} value={(field.value as string) ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.periodTill`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <DateInput {...field} value={(field.value as string) ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td>
                      <FormField
                        control={form.control}
                        name={`lines.${index}.remarks`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input placeholder="Optional" {...field} value={(field.value as string) ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </td>
                    <td className="pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={fields.length === 1}
                        onClick={() => remove(index)}
                        aria-label="Remove row"
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Strong totals bar */}
          <div className="flex items-center justify-end gap-6 border-t bg-muted/30 px-4 py-3">
            <span className="text-sm font-medium text-muted-foreground">Total Amount</span>
            <span className="text-xl font-semibold tabular-nums text-foreground">
              {currencyCode && <span className="mr-1 text-sm font-medium text-muted-foreground">{currencyCode}</span>}
              {total.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </span>
          </div>
        </FormSection>

        {formError && (
          <p className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            <AlertCircleIcon className="size-4 shrink-0" />
            {formError}
          </p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 border-t pt-4">
          <Button type="button" variant="outline" asChild>
            <Link href="/accounting/vouchers/jv_maintenance_voucher">Cancel</Link>
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? (isEdit ? "Saving…" : "Creating…") : isEdit ? "Save changes" : "Create JV service charges"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
