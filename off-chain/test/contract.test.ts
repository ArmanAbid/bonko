import { describe, expect, it } from "vitest";

import {
  derivePayrollPolicy,
  deriveSettings,
  deriveTreasury,
  getValidators,
  scriptHashOf,
  SETTINGS_TOKEN_NAME,
  TREASURY_TOKEN_NAME,
} from "../src/contract.js";
import { loadBlueprint } from "../src/node.js";

const parsed = loadBlueprint("../blueprint/plutus.json");
const blueprint = parsed.ok ? parsed.blueprint : null;

describe.skipIf(!blueprint)("contract derivation", () => {
  const validators = getValidators(blueprint!);

  const settingsParams = {
    seedUtxo: { txHash: "00".repeat(32), outputIndex: 0 },
    proposeAuth: { kind: "key" as const, hash: "11".repeat(28) },
    applyAuth: { kind: "key" as const, hash: "11".repeat(28) },
    applyDelay: 0,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  };

  it("derives deterministic Settings identifiers", () => {
    const a = deriveSettings(validators, settingsParams, 0);
    const b = deriveSettings(validators, settingsParams, 0);
    expect(a.policyId).toBe(b.policyId);
    expect(a.policyId).toHaveLength(56);
    expect(a.address.startsWith("addr_test1")).toBe(true);
    expect(a.nftUnit).toBe(a.policyId + SETTINGS_TOKEN_NAME);
  });

  it("derives a treasury script tied to its seed and settings", () => {
    const settings = deriveSettings(validators, settingsParams, 0);
    const params = {
      seedUtxo: { txHash: "22".repeat(32), outputIndex: 1 },
      settingsPolicy: settings.policyId,
      settingsTokenName: SETTINGS_TOKEN_NAME,
      walletTokenName: TREASURY_TOKEN_NAME,
      admin: { kind: "key" as const, hash: "11".repeat(28) },
    };
    const treasury = deriveTreasury(validators, params, 0);
    expect(treasury.policyId).toHaveLength(56);
    expect(treasury.address.startsWith("addr_test1")).toBe(true);
    expect(treasury.nftUnit).toBe(treasury.policyId + TREASURY_TOKEN_NAME);

    // A different seed is a different wallet.
    const other = deriveTreasury(
      validators,
      { ...params, seedUtxo: { txHash: "33".repeat(32), outputIndex: 0 } },
      0,
    );
    expect(other.policyId).not.toBe(treasury.policyId);
  });

  it("derives a payroll policy pinned to the treasury", () => {
    const settings = deriveSettings(validators, settingsParams, 0);
    const treasury = deriveTreasury(
      validators,
      {
        seedUtxo: { txHash: "22".repeat(32), outputIndex: 1 },
        settingsPolicy: settings.policyId,
        settingsTokenName: SETTINGS_TOKEN_NAME,
        walletTokenName: TREASURY_TOKEN_NAME,
        admin: { kind: "key", hash: "11".repeat(28) },
      },
      0,
    );
    const payroll = derivePayrollPolicy(
      validators,
      {
        wallet: { kind: "script", hash: treasury.policyId },
        walletTokenName: TREASURY_TOKEN_NAME,
        maxOutflow: 100_000_000_000,
        maxFee: 5_000_000,
      },
      0,
    );
    expect(scriptHashOf(payroll)).toHaveLength(56);

    // Caps are part of the script hash.
    const tighter = derivePayrollPolicy(
      validators,
      {
        wallet: { kind: "script", hash: treasury.policyId },
        walletTokenName: TREASURY_TOKEN_NAME,
        maxOutflow: 10_000_000_000,
        maxFee: 5_000_000,
      },
      0,
    );
    expect(scriptHashOf(tighter)).not.toBe(scriptHashOf(payroll));
  });
});
