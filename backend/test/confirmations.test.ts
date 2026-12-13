/**
 * Confirmation counting.
 *
 * The arithmetic is small but it is the thing a person trusts after paying a
 * payroll: "is it in a block, and how deep?". These tests pin the definition
 * down and make sure a provider outage never masquerades as zero confirmations.
 *
 *   confirmations = tip height − inclusion height + 1
 *
 * so the transaction in the tip block has 1, one block behind has 2, and so on.
 */

import { describe, expect, it } from "vitest";

import { ChainService } from "../src/chain.js";

const HASH = "ab".repeat(32);

/** A ChainService with the network stripped out: only the maths is under test. */
function withProvider(
  options: {
    tip?: { height: number | null } | null;
    tx?: Record<string, unknown> | undefined;
    txThrows?: boolean;
    noFetch?: boolean;
  },
): ChainService {
  const chain = Object.create(ChainService.prototype) as ChainService;
  Object.assign(chain, {
    tip: async () =>
      options.tip === null
        ? null
        : { height: options.tip?.height ?? null, slot: 1, time: 1, hash: "tip" },
    provider: () =>
      options.noFetch
        ? {}
        : {
            fetchTxInfo: async () => {
              if (options.txThrows) throw new Error("koios said no");
              return options.tx;
            },
          },
  });
  return chain;
}

describe("tx confirmations", () => {
  it("counts the inclusion block as the first confirmation", async () => {
    const chain = withProvider({ tip: { height: 100 }, tx: { blockHeight: 100, block: "aa" } });
    const status = await chain.txStatus(HASH);
    expect(status).toMatchObject({
      found: true,
      blockHeight: 100,
      confirmations: 1,
      confirmed: true,
      tipHeight: 100,
    });
  });

  it("adds one per block on top", async () => {
    const chain = withProvider({ tip: { height: 112 }, tx: { blockHeight: 100, block: "aa" } });
    const status = await chain.txStatus(HASH);
    expect(status.confirmations).toBe(13);
  });

  it("accepts a string height from a provider that serialises it", async () => {
    const chain = withProvider({ tip: { height: 50 }, tx: { block_height: "48" } });
    const status = await chain.txStatus(HASH);
    expect(status.blockHeight).toBe(48);
    expect(status.confirmations).toBe(3);
  });

  it("reports a mempool hash as not found, not as an error", async () => {
    const chain = withProvider({ tip: { height: 100 }, tx: undefined });
    const status = await chain.txStatus(HASH);
    expect(status).toMatchObject({ found: false, confirmations: 0, confirmed: false });
  });

  it("treats a provider error on an unknown hash as not found", async () => {
    const chain = withProvider({ tip: { height: 100 }, txThrows: true });
    await expect(chain.txStatus(HASH)).resolves.toMatchObject({ found: false });
  });

  it("refuses to invent confirmations when the provider is down", async () => {
    const chain = withProvider({ tip: null });
    await expect(chain.txStatus(HASH)).rejects.toThrow(/confirmations are unknown/i);
  });

  it("rejects anything that is not a 32-byte hash", async () => {
    const chain = withProvider({ tip: { height: 1 }, tx: undefined });
    await expect(chain.txStatus("abc")).rejects.toThrow(/32-byte/);
    await expect(chain.txStatus("zz".repeat(32))).rejects.toThrow(/32-byte/);
  });

  it("says so when the provider cannot read transactions at all", async () => {
    const chain = withProvider({ tip: { height: 1 }, noFetch: true });
    await expect(chain.txStatus(HASH)).rejects.toThrow(/cannot read transactions/i);
  });
});
