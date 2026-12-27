/**
 * Twelve monthly figures kept apart by currency. Amounts in different
 * currencies are never added together: each code has its own months.
 */
export type CurrencyMonths = Map<string, number[]>;

export type CurrencyAmount = { code: string; value: number };

export function addToMonth(into: CurrencyMonths, code: string, month: number, value: number) {
  const months = into.get(code) ?? (Array(12).fill(0) as number[]);
  months[month] += value;
  into.set(code, months);
}

const isShown = (a: CurrencyAmount) => Math.abs(a.value) >= 0.005;

/** One month's figures, in the given currency order, leaving out the empty ones. */
export function monthAmounts(from: CurrencyMonths | undefined, month: number, codes: string[]): CurrencyAmount[] {
  return codes.map((code) => ({ code, value: from?.get(code)?.[month] ?? 0 })).filter(isShown);
}

/** The year's figures, in the given currency order, leaving out the empty ones. */
export function yearAmounts(from: CurrencyMonths | undefined, codes: string[]): CurrencyAmount[] {
  return codes
    .map((code) => ({ code, value: (from?.get(code) ?? []).reduce((s, v) => s + v, 0) }))
    .filter(isShown);
}

/**
 * What a ledger line says in the currency its voucher was written in. A line
 * with a base value but no document value (an exchange difference) has only its
 * base figure to show, so it is kept in base rather than dropped.
 */
export function ownCurrencyNet(
  line: {
    debit_amount: unknown;
    credit_amount: unknown;
    doc_debit_amount: unknown;
    doc_credit_amount: unknown;
    currency_code: unknown;
  },
  baseCode: string,
): CurrencyAmount {
  const base = Number(line.debit_amount ?? 0) - Number(line.credit_amount ?? 0);
  const doc = Number(line.doc_debit_amount ?? 0) - Number(line.doc_credit_amount ?? 0);
  if (!line.currency_code || (doc === 0 && base !== 0)) return { code: baseCode, value: base };
  return { code: String(line.currency_code), value: doc };
}
