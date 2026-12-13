/**
 * How a run is split across Cardano transactions.
 *
 * A payment run can hold more outputs than a single transaction can carry, so
 * large runs are sent in batches. Keeping the rule in one place means the button
 * copy, the dialog and the receipt all agree on how many transactions to expect.
 */

/** Outputs per transaction. Conservative enough to stay inside the ledger limit. */
export const MAX_OUTPUTS = 10;

export function chunk<T>(items: T[], size = MAX_OUTPUTS): T[][] {
  if (items.length === 0) return [];
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    out.push(items.slice(index, index + size));
  }
  return out;
}

/** Number of transactions a run of `outputs` recipients will take. */
export function transactionCount(outputs: number): number {
  return outputs <= 0 ? 0 : Math.ceil(outputs / MAX_OUTPUTS);
}
