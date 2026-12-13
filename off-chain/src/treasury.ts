/**
 * Treasury transactions: the IOG ContractsLibrary smart wallet + Settings,
 * with Bonko's payroll spender.
 *
 * A treasury is one NFT-bearing UTxO governed by an M-of-N member floor (read
 * from a Settings reference input) and a set of delegated withdraw-0 spenders.
 * Bonko registers `payroll_policy` as its spender, so every payout is also
 * checked for ADA-only, key-controlled recipients and per-spend caps.
 *
 * The parts come from `@contracts-library/meshjs`; only the compiled scripts
 * come from Bonko's blueprint (see `contract.ts`).
 */

import {
  type Asset,
  type BuiltTx,
  output,
  type PartEntry,
  type PlutusScript,
  resolveScriptHash,
  type TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import {
  type Credential,
  launchParts,
  type SettingsDatum,
  type WalletConfig,
  walletConfigToData,
  type WalletDatum,
  walletDepositParts,
  walletMintParts,
  walletSpendParts,
  type WalletUpdatePermissionsParams,
  walletUpdatePermissionsParts,
  walletCloseParts,
} from "@contracts-library/meshjs";

import { TREASURY_TOKEN_NAME } from "./contract.js";

/** The `Data` marker a stateless delegated script stores in the datum map. */
export const STATELESS_DATA = 0;

/** A datum with a single Bonko payroll spender and no deposit gate. */
export function payrollDatum(spenderScriptHash: string): WalletDatum {
  return {
    spenders: [{ scriptHash: spenderScriptHash, data: STATELESS_DATA }],
    depositors: [],
  };
}

/** The Settings `current` value read by the treasury on every spend. */
export function walletConfigDatum(config: WalletConfig): SettingsDatum {
  return {
    current: walletConfigToData(config),
    next: null,
    nextApply: null,
  };
}

// --------------------------------------------------------------- Deploy

export type DeployTreasuryParams = {
  /** Settings script (already parameterised). */
  settingsScript: PlutusScript;
  settingsSeed: UTxO;
  settingsDatum: SettingsDatum;
  /** Treasury script (already parameterised). */
  treasuryScript: PlutusScript;
  treasurySeed: UTxO;
  payrollPolicyScript: PlutusScript;
  /** The admin key credential baked into both scripts. */
  admin: Credential;
  walletTokenName?: string;
  networkId?: 0 | 1;
};

/**
 * The parts that launch a Settings instance and mint the treasury in one
 * transaction. Both one-shot mints spend their own seed UTxO, and the payroll
 * spender is registered so the treasury can spend immediately.
 */
export function deployTreasuryParts(params: DeployTreasuryParams): PartEntry[] {
  const walletTokenName = params.walletTokenName ?? TREASURY_TOKEN_NAME;
  const networkId = params.networkId ?? 0;

  const settings = launchParts({
    script: params.settingsScript,
    seedUtxo: params.settingsSeed,
    datum: params.settingsDatum,
    applyAuth: params.admin,
    networkId,
  });

  const treasury = walletMintParts({
    script: params.treasuryScript,
    walletTokenName,
    seedUtxo: params.treasurySeed,
    datum: payrollDatum(scriptHash(params.payrollPolicyScript)),
    admin: params.admin,
    registerScripts: [params.payrollPolicyScript],
    networkId,
  });

  return [...settings, ...treasury];
}

// --------------------------------------------------------------- Spend

export type TreasuryPayout = { address: string; lovelace: bigint };

export type SpendTreasuryParams = {
  treasuryScript: PlutusScript;
  treasuryUtxo: UTxO;
  settingsUtxo: UTxO;
  payrollPolicyScript: PlutusScript;
  /** Payouts; every one must be ADA-only to a key-controlled address. */
  payouts: TreasuryPayout[];
  /** Member key hashes satisfying the Settings threshold. */
  signers: string[];
  /** POSIX ms bounds; optional because the payroll policy is stateless. */
  validFrom?: number;
  validUntil?: number;
};

/**
 * The parts that spend from the treasury. The first payout is the library's
 * `payoutAddress`; the rest are appended as ordinary outputs. Change keeps the
 * NFT and is the input value minus every payout, so the fee comes from the
 * signer's wallet rather than the treasury.
 */
export function spendTreasuryParts(params: SpendTreasuryParams): PartEntry[] {
  if (params.payouts.length === 0) {
    throw new Error("A treasury spend needs at least one payout");
  }
  const [first, ...rest] = params.payouts;
  const total = params.payouts.reduce((sum, p) => sum + p.lovelace, 0n);
  const change = subtractLovelace(params.treasuryUtxo.output.amount, total);

  return [
    ...walletSpendParts({
      script: params.treasuryScript,
      walletUtxo: params.treasuryUtxo,
      settingsUtxo: params.settingsUtxo,
      datum: payrollDatum(scriptHash(params.payrollPolicyScript)),
      payoutAddress: first!.address,
      payoutAmount: lovelace(first!.lovelace),
      changeAmount: change,
      signers: params.signers,
      spenderScripts: [params.payrollPolicyScript],
      validFrom: params.validFrom,
      validUntil: params.validUntil,
    }),
    ...rest.map((payout) =>
      output({ address: payout.address, value: { lovelace: payout.lovelace } }),
    ),
  ];
}

// --------------------------------------------------------------- Deposit

export type DepositTreasuryParams = {
  treasuryScript: PlutusScript;
  treasuryUtxo: UTxO;
  payrollPolicyScript: PlutusScript;
  lovelace: bigint;
};

/** Add ADA to the treasury through the wallet's own deposit action. */
export function depositTreasuryParts(
  params: DepositTreasuryParams,
): PartEntry[] {
  return walletDepositParts({
    script: params.treasuryScript,
    walletUtxo: params.treasuryUtxo,
    datum: payrollDatum(scriptHash(params.payrollPolicyScript)),
    deposit: lovelace(params.lovelace),
    depositorScripts: [],
  });
}

// --------------------------------------------------------------- Admin

export type UpdateTreasuryParams = Omit<
  WalletUpdatePermissionsParams,
  "newDatum"
> & {
  payrollPolicyScript: PlutusScript;
  /** Complete replacement datum (usually the same payroll spender). */
  datum?: WalletDatum;
  topUpLovelace?: bigint;
};

/** Rewrite the treasury's spender/depositor maps (admin only). */
export function updateTreasuryParts(
  params: UpdateTreasuryParams,
): PartEntry[] {
  const {
    payrollPolicyScript,
    datum,
    topUpLovelace,
    ...rest
  } = params;
  return walletUpdatePermissionsParts({
    ...rest,
    newDatum: datum ?? payrollDatum(scriptHash(payrollPolicyScript)),
    topUpLovelace,
  });
}

export type CloseTreasuryParams = {
  treasuryScript: PlutusScript;
  treasuryUtxo: UTxO;
  payrollPolicyScript: PlutusScript;
  admin: Credential;
  walletTokenName?: string;
};

/** Burn the treasury NFT, release the funds, unregister the payroll spender. */
export function closeTreasuryParts(params: CloseTreasuryParams): PartEntry[] {
  return walletCloseParts({
    script: params.treasuryScript,
    walletUtxo: params.treasuryUtxo,
    walletTokenName: params.walletTokenName ?? TREASURY_TOKEN_NAME,
    admin: params.admin,
    deregisterScripts: [params.payrollPolicyScript],
  });
}

// --------------------------------------------------------------- Build

/** Build any of the parts above with a CIP-30 wallet address as payer. */
export async function buildWithPayer(
  builder: TxBuilder,
  parts: PartEntry[],
  payerAddress: string,
): Promise<BuiltTx> {
  return builder.build(parts, { payer: payerAddress });
}

// --------------------------------------------------------------- Utils

function lovelace(quantity: bigint): Asset[] {
  return [{ unit: "lovelace", quantity: quantity.toString() }];
}

/** Sum of lovelace in an asset list. */
export function lovelaceOf(amount: Asset[]): bigint {
  return amount
    .filter((asset) => asset.unit === "lovelace")
    .reduce((sum, asset) => sum + BigInt(asset.quantity), 0n);
}

/** Remove `quantity` lovelace while preserving every other asset (the NFT). */
export function subtractLovelace(amount: Asset[], quantity: bigint): Asset[] {
  const current = lovelaceOf(amount);
  if (current < quantity) {
    throw new Error(
      `Treasury has ${current} lovelace but the payouts need ${quantity}`,
    );
  }
  const next = current - quantity;
  return amount
    .filter((asset) => asset.unit !== "lovelace")
    .concat({ unit: "lovelace", quantity: next.toString() });
}

/** Script hash of a Plutus script. */
export function scriptHash(script: PlutusScript): string {
  return resolveScriptHash(script.code, script.version);
}
