import { describe, expect, it } from "vitest";

import {
  adaString,
  emptyState,
  lineNet,
  normalizeState,
  recipientsFromRun,
  runTotal,
  type State,
} from "../src/types.js";

const TESTNET = "addr_test1vzpwq95z3xyum8vqndgdd9mdnmafh3djcxnc6jemlgdmswcve6tkw";

function state(): State {
  return {
    ...emptyState("2026-10-23"),
    people: [
      {
        id: "p1",
        name: "Ana Rivera",
        initials: "AR",
        role: "Designer",
        kind: "Employee",
        basis: "Monthly",
        wallet: TESTNET,
        tint: "#d7e3cd",
        defaultAmount: 4200,
        teamId: null,
      },
    ],
    runs: [
      {
        id: "r1",
        name: "October",
        period: "October 2026",
        createdAt: "2026-10-20",
        status: "approved",
        signatures: [],
        lines: [
          {
            personId: "p1",
            amount: 4200,
            basis: "Monthly",
            adjust: { kind: "bonus", mode: "pct", value: 10, reason: "Launch" },
          },
        ],
      },
    ],
  };
}

describe("line math", () => {
  it("applies a percentage bonus and keeps cents exact", () => {
    expect(lineNet(state().runs[0]!.lines[0]!)).toBe(4620);
  });

  it("never pays a negative line", () => {
    expect(
      lineNet({
        personId: "p1",
        amount: 100,
        basis: "x",
        adjust: { kind: "deduction", mode: "ada", value: 150, reason: "advance" },
      }),
    ).toBe(0);
  });

  it("sums a run", () => {
    expect(runTotal(state().runs[0]!)).toBe(4620);
  });
});

describe("adaString", () => {
  it("formats without float artefacts", () => {
    expect(adaString(4200)).toBe("4200");
    expect(adaString(4200.5)).toBe("4200.5");
    expect(adaString(0.1 + 0.2)).toBe("0.3");
  });
});

describe("recipientsFromRun", () => {
  it("resolves people and nets the lines", () => {
    expect(recipientsFromRun(state(), "r1")).toEqual([
      { id: "p1", name: "Ana Rivera", address: TESTNET, ada: "4620" },
    ]);
  });

  it("fails loudly when a line points at a removed person", () => {
    const broken = { ...state(), people: [] };
    expect(() => recipientsFromRun(broken, "r1")).toThrow(/no longer in the directory/);
  });
});

describe("normalizeState", () => {
  it("fills optional collections without replacing real data", () => {
    const normalized = normalizeState({
      ...emptyState(),
      people: [],
      runs: [],
      wallet: { address: "", balance: 0, policy: { threshold: 0, signers: [] } },
    } satisfies State);
    expect(normalized.teams).toEqual([]);
    expect(normalized.schedules).toEqual([]);
    expect(normalized.wallet.policy.threshold).toBe(1);
    expect(normalized.workspace?.name).toBe("My workspace");
  });
});
