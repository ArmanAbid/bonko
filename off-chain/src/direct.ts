/**
 * Direct payout transactions: ordinary ADA, multiple recipient outputs.
 *
 * This is the critical path from the Bonko plan. No validator runs, no
 * metadata carries employee data, and the connected wallet signs the exact
 * transaction the review screen shows. The builder selects inputs, change and
 * the real fee from the payer's UTxOs through the provider.
 */

import { type BuiltTx, output, type TxBuilder } from "@meshsdk/core";

export type PayoutOutput = {
  address: string;
  lovelace: bigint;
  /** Application label, echoed in the review; never written on chain. */
  label?: string;
};

export type DirectPayoutRequest = {
  /** The CIP-30 wallet's change address (bech32). */
  payerAddress: string;
  outputs: PayoutOutput[];
  /**
   * UTxOs a previous build in the same request already spent. Mesh can then
   * avoid them without a fresh provider read.
   */
  after?: unknown[];
};

/**
 * Build one unsigned multi-output ADA transaction. The result carries the
 * exact fee and change Mesh settled on; `built.tx` is the CBOR to hand to a
 * CIP-30 wallet's `signTx(tx, true)`.
 */
export async function buildDirectPayout(
  builder: TxBuilder,
  request: DirectPayoutRequest,
): Promise<BuiltTx> {
  if (request.outputs.length === 0) {
    throw new Error("A payout needs at least one output");
  }
  for (const item of request.outputs) {
    if (item.lovelace <= 0n) {
      throw new Error(`Output to ${item.address} must be greater than zero`);
    }
  }

  const parts = request.outputs.map((item) =>
    output({
      address: item.address,
      value: { lovelace: item.lovelace },
    }),
  );

  return builder.build(parts, {
    payer: request.payerAddress,
    ...(request.after ? { after: request.after as never } : {}),
  });
}
