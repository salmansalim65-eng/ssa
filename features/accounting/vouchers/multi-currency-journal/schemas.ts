import { z } from "zod";

/**
 * One line of a multi-currency journal.
 *
 * The voucher has ONE currency and ONE conversion, in its header, and every
 * line's Amount is in it. That is the whole of the simplification: a voucher
 * used to ask for a currency and a rate on every row, plus a cross-rate table
 * above the grid to work them out, and balancing it meant balancing figures in
 * three currencies at once.
 *
 * Where a line's ACCOUNT is kept in a currency that is neither the voucher's
 * nor base — a party in AED on a voucher written in rupees — two more cells
 * appear on that row alone: A/c Rate (base per one unit of the account's
 * currency) and A/c Amount (what the account receives in its own). Typing
 * either works out the other. They say what the ACCOUNT gets; the base side is
 * still Amount x the voucher's rate, so the ledger and the grid cannot read
 * differently.
 */
export const multiCurrencyJournalLineSchema = z.object({
  costCenterId: z.string().uuid("Select a cost center").optional().or(z.literal("")),
  accountId: z.string().uuid("Select the account"),
  side: z.enum(["debit", "credit"]),
  /** In the VOUCHER's currency. */
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  /** Base per one unit of the account's own currency. Only on a line that needs it. */
  accountRate: z.coerce.number().nonnegative().optional(),
  /** What the account itself receives, in its own currency. */
  accountAmount: z.coerce.number().nonnegative().optional(),
  // What this particular line is for. Stored on the journal line itself, so it
  // shows against the account in the ledger rather than only in the voucher's
  // one narration.
  remarks: z.string().trim().max(200, "Keep it under 200 characters").optional().or(z.literal("")),
});

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export const multiCurrencyJournalSchema = z
  .object({
    entryDate: z.string().date("Enter a valid date"),
    currencyId: z.string().uuid("Select a currency"),
    exchangeRate: z.coerce.number().positive("Currency conversion is required"),
    narration: z.string().trim().max(500, "Keep it under 500 characters").optional().or(z.literal("")),
    lines: z.array(multiCurrencyJournalLineSchema).min(2, "Add at least one debit and one credit line"),
  })
  .refine(
    (v) => {
      // One currency, so balancing it is the arithmetic anybody expects:
      // debits equal credits. In base they then equal too, because every line
      // converts at the same rate.
      const debit = round2(v.lines.filter((l) => l.side === "debit").reduce((s, l) => s + l.amount, 0));
      const credit = round2(v.lines.filter((l) => l.side === "credit").reduce((s, l) => s + l.amount, 0));
      return debit > 0 && Math.abs(debit - credit) < 0.01;
    },
    {
      message: "Debit and credit must balance",
      path: ["lines"],
    },
  );

export type MultiCurrencyJournalLineInput = z.output<typeof multiCurrencyJournalLineSchema>;
export type MultiCurrencyJournalInput = z.output<typeof multiCurrencyJournalSchema>;
export type MultiCurrencyJournalFormValues = z.input<typeof multiCurrencyJournalSchema>;
