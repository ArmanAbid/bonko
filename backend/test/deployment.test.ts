import { describe, expect, it } from "vitest";

import { loadBlueprint } from "bonko-off-chain/node";

import {
  deploymentView,
  previewDeployment,
  scriptsFor,
  type DeploymentInput,
} from "../src/deployment.js";

const SEED_A = { txHash: "11".repeat(32), outputIndex: 0 };
const SEED_B = { txHash: "22".repeat(32), outputIndex: 1 };
const ADMIN = "ab".repeat(28);

function input(overrides: Partial<DeploymentInput> = {}): DeploymentInput {
  return {
    network: "preview",
    networkId: 0,
    adminKeyHash: ADMIN,
    settingsSeed: SEED_A,
    treasurySeed: SEED_B,
    applyDelay: 60_000,
    settingsTokenName: "73657474696e6773",
    treasuryTokenName: "424f4e4b4f",
    maxOutflow: 50_000_000_000n,
    maxFee: 2_000_000n,
    walletConfig: { members: [ADMIN], threshold: 1 },
    ...overrides,
  };
}

function validators() {
  const blueprint = loadBlueprint();
  expect(blueprint.ok).toBe(true);
  if (!blueprint.ok) throw new Error(blueprint.error);
  return blueprint.validators;
}

describe("deployment derivation", () => {
  it("derives stable script ids from the real blueprint", () => {
    const { record } = previewDeployment(input(), validators());

    expect(record.settings.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(record.treasury.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(record.payroll.scriptHash).toMatch(/^[0-9a-f]{56}$/);
    expect(record.settings.policyId).not.toBe(record.treasury.policyId);
    expect(record.settings.address.startsWith("addr_test1")).toBe(true);
    expect(record.treasury.address.startsWith("addr_test1")).toBe(true);
    expect(record.payroll.rewardAddress.startsWith("stake_test1")).toBe(true);
    expect(record.treasury.nftUnit).toBe(record.treasury.policyId + "424f4e4b4f");
    expect(record.settings.nftUnit).toBe(record.settings.policyId + "73657474696e6773");
  });

  it("is deterministic for the same parameters", () => {
    const first = previewDeployment(input(), validators()).record;
    const second = previewDeployment(input(), validators()).record;
    expect(second.settings.policyId).toBe(first.settings.policyId);
    expect(second.treasury.policyId).toBe(first.treasury.policyId);
    expect(second.payroll.scriptHash).toBe(first.payroll.scriptHash);
  });

  it("changes the treasury and payroll when the seed changes", () => {
    const first = previewDeployment(input(), validators()).record;
    const second = previewDeployment(
      input({ treasurySeed: { txHash: "33".repeat(32), outputIndex: 0 } }),
      validators(),
    ).record;
    expect(second.treasury.policyId).not.toBe(first.treasury.policyId);
    expect(second.payroll.scriptHash).not.toBe(first.payroll.scriptHash);
  });

  it("round-trips a stored record through scriptsFor", () => {
    const { record } = previewDeployment(input(), validators());
    const scripts = scriptsFor(record, validators());
    expect(scripts.settings.policyId).toBe(record.settings.policyId);
    expect(scripts.treasury.policyId).toBe(record.treasury.policyId);
  });

  it("exposes a public view without build internals", () => {
    const { record } = previewDeployment(input(), validators());
    const view = deploymentView(record);
    expect(view?.treasury.address).toBe(record.treasury.address);
    expect(view?.walletConfig).toEqual({ members: [ADMIN], threshold: 1 });
    expect(view?.payroll.maxOutflow).toBe("50000000000");
  });
});
