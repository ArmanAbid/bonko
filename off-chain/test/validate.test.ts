import { describe, expect, it } from "vitest";

import {
  adaToLovelace,
  checkAddress,
  formatAda,
  lovelaceToAda,
  planBatches,
  validateRun,
} from "../src/validate.js";

const TESTNET_KEY = "addr_test1vpvx0sacufuypa2k4sngk7q40zc5c4npl337uusdh64kv0c7e4cxr";
const MAINNET_KEY =
  "addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x";

describe("adaToLovelace", () => {
  it("converts whole and fractional ADA exactly", () => {
    expect(adaToLovelace("1")).toBe(1_000_000n);
    expect(adaToLovelace("0.000001")).toBe(1n);
    expect(adaToLovelace("4200.50")).toBe(4_200_500_000n);
    expect(adaToLovelace(1.23)).toBe(1_230_000n);
  });

  it("rejects more than six decimals and negatives", () => {
    expect(() => adaToLovelace("1.0000001")).toThrow();
    expect(() => adaToLovelace("-1")).toThrow();
  });
});

describe("lovelace formatting", () => {
  it("round-trips", () => {
    expect(lovelaceToAda(4_200_500_000n)).toBe("4200.500000");
    expect(formatAda(4_200_500_000n)).toBe("4200.50");
    expect(formatAda(1_000_000n)).toBe("1.00");
  });
});

describe("checkAddress", () => {
  it("accepts a key address on the expected network", () => {
    const result = checkAddress(TESTNET_KEY, 0);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("key");
    expect(result.keyHash).toBe(
      "5867c3b8e27840f556ac268b781578b14c5661fc63ee720dbeab663f",
    );
  });

  it("rejects a mainnet address on a test network", () => {
    const result = checkAddress(MAINNET_KEY, 0);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/mainnet/i);
  });

  it("rejects malformed addresses", () => {
    const result = checkAddress("addr1not-an-address", 0);
    expect(result.ok).toBe(false);
  });
});

describe("validateRun", () => {
  it("normalises amounts and sums integer lovelace", () => {
    const result = validateRun(
      [
        { id: "p1", name: "Ana", address: TESTNET_KEY, ada: "4200.50" },
        { id: "p2", name: "Milo", address: MAINNET_KEY, lovelace: 1_850_000_000n },
      ],
      { networkId: 0 },
    );
    // The mainnet row is rejected; the testnet row survives.
    expect(result.ok).toBe(false);
    expect(result.recipients).toHaveLength(1);
    expect(result.totalLovelace).toBe(4_200_500_000n);
    expect(result.errors[0]?.field).toBe("address");
  });

  it("rejects duplicate recipients", () => {
    const result = validateRun(
      [
        { id: "a", address: TESTNET_KEY, ada: "1" },
        { id: "b", address: TESTNET_KEY, ada: "2" },
      ],
      { networkId: 0 },
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.reason.includes("Duplicate"))).toBe(true);
  });

  it("rejects zero amounts", () => {
    const result = validateRun(
      [{ id: "c", address: TESTNET_KEY, ada: "0" }],
      { networkId: 0 },
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.field === "amount")).toBe(true);
  });
});

describe("planBatches", () => {
  it("splits by transaction size", () => {
    const recipients = Array.from({ length: 300 }, (_, i) => ({
      address: TESTNET_KEY,
      keyHash: "00".repeat(28),
      lovelace: 1_000_000n,
      id: String(i),
    }));
    const batches = planBatches(recipients, {
      maxTxSizeBytes: 16_384,
      bytesPerOutput: 72,
      reserveBytes: 1_200,
    });
    expect(batches.length).toBeGreaterThan(1);
    expect(batches.reduce((n, b) => n + b.recipients.length, 0)).toBe(300);
  });
});
