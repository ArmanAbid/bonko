/**
 * The treasury deployment record.
 *
 * A treasury is only usable if we remember the parameters it was created with:
 * the two one-shot seeds, the admin key, the token names and the caps. Script
 * bytes are re-derived from the blueprint on every request, so this file holds
 * *parameters*, never compiled code — the blueprint stays the contract.
 */

import type {
  PlutusScript,
  TxInput,
} from "@meshsdk/core";
import type {
  Credential,
  SettingsDatum,
  SettingsParams,
  WalletConfig,
  WalletDatum,
  WalletParams,
} from "@contracts-library/meshjs";

import {
  derivePayrollPolicy,
  deriveSettings,
  deriveTreasury,
  payrollDatum,
  rewardAddressOf,
  scriptHash,
  walletConfigDatum,
  type BonkoValidators,
  type Network,
  type SettingsDeployment,
  type TreasuryDeployment,
} from "bonko-off-chain";

import { conflict } from "./errors.js";
import { JsonStore } from "./store.js";

export type DeploymentStatus = "pending" | "active" | "closed";

export type DeploymentRecord = {
  version: 1;
  status: DeploymentStatus;
  network: Network;
  networkId: 0 | 1;
  adminKeyHash: string;
  createdAt: string;
  updatedAt: string;
  /** The deploy transaction, once it has been built (and then submitted). */
  txHash?: string;
  settings: {
    seed: TxInput;
    applyDelay: number;
    tokenName: string;
    policyId: string;
    address: string;
    nftUnit: string;
  };
  treasury: {
    seed: TxInput;
    tokenName: string;
    policyId: string;
    address: string;
    nftUnit: string;
  };
  payroll: {
    /** Per-spend net outflow cap, in lovelace. */
    maxOutflow: string;
    /** Per-spend fee cap, in lovelace. */
    maxFee: string;
    scriptHash: string;
    rewardAddress: string;
  };
  walletConfig: WalletConfig;
};

export type DeploymentInput = {
  network: Network;
  networkId: 0 | 1;
  adminKeyHash: string;
  settingsSeed: TxInput;
  treasurySeed: TxInput;
  applyDelay: number;
  settingsTokenName: string;
  treasuryTokenName: string;
  maxOutflow: bigint;
  maxFee: bigint;
  walletConfig: WalletConfig;
};

export type DeploymentScripts = {
  admin: Credential;
  settings: SettingsDeployment;
  treasury: TreasuryDeployment;
  payroll: PlutusScript;
  settingsDatum: SettingsDatum;
  treasuryDatum: WalletDatum;
  payrollRewardAddress: string;
};

function adminCredential(record: Pick<DeploymentRecord, "adminKeyHash">): Credential {
  return { kind: "key", hash: record.adminKeyHash };
}

function settingsParams(record: DeploymentRecord): SettingsParams {
  const admin = adminCredential(record);
  return {
    seedUtxo: record.settings.seed,
    proposeAuth: admin,
    applyAuth: admin,
    applyDelay: record.settings.applyDelay,
    settingsTokenName: record.settings.tokenName,
  };
}

function walletParams(record: DeploymentRecord): WalletParams {
  return {
    seedUtxo: record.treasury.seed,
    settingsPolicy: record.settings.policyId,
    settingsTokenName: record.settings.tokenName,
    walletTokenName: record.treasury.tokenName,
    admin: adminCredential(record),
  };
}

/**
 * Derive every script and address from deployment parameters. Pure: no chain
 * access. Throws a 409 when the stored parameters no longer produce the stored
 * script hashes, which means the blueprint was rebuilt and a redeploy is due.
 */
export function scriptsFor(
  record: DeploymentRecord,
  validators: BonkoValidators,
): DeploymentScripts {
  const settings = deriveSettings(validators, settingsParams(record), record.networkId);
  if (settings.policyId !== record.settings.policyId) {
    throw conflict(
      "The blueprint no longer produces the deployed settings script. Rebuild the on-chain component and redeploy the treasury.",
      { stored: record.settings.policyId, derived: settings.policyId },
    );
  }

  const treasury = deriveTreasury(validators, walletParams(record), record.networkId);
  if (treasury.policyId !== record.treasury.policyId) {
    throw conflict(
      "The blueprint no longer produces the deployed treasury script. Rebuild the on-chain component and redeploy the treasury.",
      { stored: record.treasury.policyId, derived: treasury.policyId },
    );
  }

  const payroll = derivePayrollPolicy(
    validators,
    {
      wallet: { kind: "script", hash: treasury.policyId },
      walletTokenName: record.treasury.tokenName,
      maxOutflow: BigInt(record.payroll.maxOutflow),
      maxFee: BigInt(record.payroll.maxFee),
    },
    record.networkId,
  );

  return {
    admin: adminCredential(record),
    settings,
    treasury,
    payroll,
    settingsDatum: walletConfigDatum(record.walletConfig),
    treasuryDatum: payrollDatum(scriptHash(payroll)),
    payrollRewardAddress: rewardAddressOf(payroll, record.networkId),
  };
}

/** Build the complete record (with derived identifiers) for a new deployment. */
export function previewDeployment(
  input: DeploymentInput,
  validators: BonkoValidators,
): { record: DeploymentRecord; scripts: DeploymentScripts } {
  const base: DeploymentRecord = {
    version: 1,
    status: "pending",
    network: input.network,
    networkId: input.networkId,
    adminKeyHash: input.adminKeyHash,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    settings: {
      seed: input.settingsSeed,
      applyDelay: input.applyDelay,
      tokenName: input.settingsTokenName,
      policyId: "",
      address: "",
      nftUnit: "",
    },
    treasury: {
      seed: input.treasurySeed,
      tokenName: input.treasuryTokenName,
      policyId: "",
      address: "",
      nftUnit: "",
    },
    payroll: {
      maxOutflow: input.maxOutflow.toString(),
      maxFee: input.maxFee.toString(),
      scriptHash: "",
      rewardAddress: "",
    },
    walletConfig: input.walletConfig,
  };

  // Derive the settings and treasury scripts first: the payroll policy is
  // parameterised by the treasury's script hash.
  const settings = deriveSettings(validators, settingsParams(base), base.networkId);
  base.settings.policyId = settings.policyId;
  base.settings.address = settings.address;
  base.settings.nftUnit = settings.nftUnit;

  const treasury = deriveTreasury(validators, walletParams(base), base.networkId);
  base.treasury.policyId = treasury.policyId;
  base.treasury.address = treasury.address;
  base.treasury.nftUnit = treasury.nftUnit;

  const payroll = derivePayrollPolicy(
    validators,
    {
      wallet: { kind: "script", hash: treasury.policyId },
      walletTokenName: base.treasury.tokenName,
      maxOutflow: BigInt(base.payroll.maxOutflow),
      maxFee: BigInt(base.payroll.maxFee),
    },
    base.networkId,
  );
  base.payroll.scriptHash = scriptHash(payroll);
  base.payroll.rewardAddress = rewardAddressOf(payroll, base.networkId);

  return {
    record: base,
    scripts: {
      admin: adminCredential(base),
      settings,
      treasury,
      payroll,
      settingsDatum: walletConfigDatum(base.walletConfig),
      treasuryDatum: payrollDatum(base.payroll.scriptHash),
      payrollRewardAddress: base.payroll.rewardAddress,
    },
  };
}

/** The public view of a deployment: no seeds, no build internals. */
export function deploymentView(record: DeploymentRecord | null) {
  if (!record) return null;
  return {
    status: record.status,
    network: record.network,
    networkId: record.networkId,
    adminKeyHash: record.adminKeyHash,
    txHash: record.txHash ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    settings: {
      address: record.settings.address,
      policyId: record.settings.policyId,
      tokenName: record.settings.tokenName,
      nftUnit: record.settings.nftUnit,
      applyDelay: record.settings.applyDelay,
      seed: record.settings.seed,
    },
    treasury: {
      address: record.treasury.address,
      policyId: record.treasury.policyId,
      tokenName: record.treasury.tokenName,
      nftUnit: record.treasury.nftUnit,
      seed: record.treasury.seed,
    },
    payroll: {
      scriptHash: record.payroll.scriptHash,
      rewardAddress: record.payroll.rewardAddress,
      maxOutflow: record.payroll.maxOutflow,
      maxFee: record.payroll.maxFee,
    },
    walletConfig: record.walletConfig,
  };
}

// ------------------------------------------------------------ Persistence

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is DeploymentRecord {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<DeploymentRecord>;
  return (
    candidate.version === 1 &&
    (candidate.status === "pending" ||
      candidate.status === "active" ||
      candidate.status === "closed") &&
    typeof candidate.network === "string" &&
    typeof candidate.adminKeyHash === "string" &&
    typeof candidate.settings === "object" &&
    typeof candidate.treasury === "object" &&
    typeof candidate.payroll === "object" &&
    isFiniteNonNegative(candidate.settings?.applyDelay) &&
    (candidate.networkId === 0 || candidate.networkId === 1) &&
    Array.isArray(candidate.walletConfig?.members) &&
    typeof candidate.walletConfig?.threshold === "number"
  );
}

function isDeploymentOrNull(value: unknown): value is DeploymentRecord | null {
  return value === null || isRecord(value);
}

export class DeploymentStore {
  private readonly store: JsonStore<DeploymentRecord | null>;

  constructor(path: string) {
    this.store = new JsonStore<DeploymentRecord | null>(
      path,
      () => null,
      isDeploymentOrNull,
    );
  }

  read(): Promise<DeploymentRecord | null> {
    return this.store.read();
  }

  async write(record: DeploymentRecord): Promise<DeploymentRecord> {
    await this.store.write(record);
    return record;
  }

  update(
    transform: (current: DeploymentRecord | null) => DeploymentRecord | null,
  ): Promise<DeploymentRecord | null> {
    return this.store.update(transform);
  }

  clear(): Promise<void> {
    return this.store.clear();
  }
}

// --------------------------------------------------------------- Helpers
