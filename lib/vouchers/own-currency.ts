/**
 * What a line is worth in its ACCOUNT's own currency.
 *
 * A voucher is written in one currency and converts once, so a line's base
 * figure is settled the moment the amount is typed: amount x the voucher's
 * rate. Where the account is kept in a third currency — a party in AED on a
 * voucher written in rupees — the question left is only how that base figure
 * is expressed to the account, and the pair of numbers answering it must agree
 * with the base rather than with each other.
 *
 * So both directions are worked out FROM the base, never from one another:
 * give a rate and the amount follows, give an amount and the rate follows. The
 * base is what the ledger carries, and nothing typed here can move it.
 */

/** Base currency per one unit of the voucher's currency. */
export function baseOf(amount: number, voucherRate: number): number {
  return Math.round(amount * voucherRate * 100) / 100;
}

/** What the account receives, at an agreed rate. */
export function accountAmountFor(base: number, accountRate: number): number {
  if (!(accountRate > 0) || !(base > 0)) return 0;
  return Math.round((base / accountRate) * 100) / 100;
}

/** The rate implied by an amount somebody insists on. */
export function accountRateFor(base: number, accountAmount: number): number {
  if (!(accountAmount > 0) || !(base > 0)) return 0;
  return Math.round((base / accountAmount) * 1_000_000) / 1_000_000;
}
