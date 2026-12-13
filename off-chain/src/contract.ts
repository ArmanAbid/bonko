/**
 * Bonko contract bindings: the CIP-57 blueprint is the contract.
 *
 * This module is framework-agnostic and browser-safe. It reads a blueprint
 * (bundled at build time or supplied by the caller), finds the validators
 * Bonko deploys, and derives parameterised scripts, policy ids and addresses.
 *
 * The on-chain validators are forks of IOG ContractsLibrary v0.2.0. The
 * off-chain transaction *parts* still come from `@contracts-library/meshjs`;
 * Bonko only substitutes the compiled code from its own blueprint, so the
 * deployed script hashes are Bonko's.
 */

import {
  applyParamsToScript,
  type Data,
  type LanguageVersion,
  mConStr0,
  type PlutusScript,
  resolveScriptHash,
  serializePlutusScript,
  serializeRewardAddress,
  type TxInput,
} from "@meshsdk/core";
import {
  credentialToData,
  fullRecipientAllowListParamsToData,
  type Credential,
  type FullRecipientAllowListParams,
  paramsToData as settingsParamsToData,
  type SettingsParams,
  walletParamsToData,
  type WalletParams,
} from "@contracts-library/meshjs";

/** Plutus language version every Bonko validator compiles to. */
export const LANGUAGE_VERSION: LanguageVersion = "V3";

/** Asset name of the Settings NFT (hex of "settings"), as the library uses it. */
export const SETTINGS_TOKEN_NAME = "73657474696e6773";

/** Asset name of the treasury NFT (hex of "BONKO"), parameterised per deploy. */
export const TREASURY_TOKEN_NAME = "424f4e4b4f";

/** Shape of the fields this library reads from a CIP-57 blueprint. */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

/** Every compiled validator Bonko may deploy, keyed by role. */
export type BonkoValidators = {
  /** Reference Settings validator (spend + mint share one program). */
  settings: string;
  /** Smart-wallet multivalidator (spend + mint share one program). */
  smartWallet: string;
  /** Bonko's composite payroll spender (withdraw-0). */
  payrollPolicy: string;
  /** Optional delegated fee cap. */
  feeCap: string;
  /** Optional delegated per-spend lovelace cap. */
  lovelaceSpendingLimit: string;
  /** Optional delegated full-recipient allow list. */
  fullRecipientAllowList: string;
};

const SUFFIXES: Record<keyof BonkoValidators, string> = {
  settings: "settings.spend",
  smartWallet: "smart_wallet.spend",
  payrollPolicy: "payroll_policy.withdraw",
  feeCap: "fee_cap.withdraw",
  lovelaceSpendingLimit: "lovelace_spending_limit.withdraw",
  fullRecipientAllowList: "full_recipient_allow_list.withdraw",
};

/**
 * Find a validator by its `<validator>.<purpose>` suffix. Aiken prefixes the
 * title with the module path (e.g. `withdrawals/fee_cap.fee_cap.withdraw`), so
 * suffix matching keeps this independent of the file layout.
 */
export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(
      `Validator "${suffix}" not found in blueprint. Available: ${known}`,
    );
  }
  return validator.compiledCode;
}

/** Pull every validator Bonko needs out of a blueprint. */
export function getValidators(blueprint: Blueprint): BonkoValidators {
  const entries = Object.entries(SUFFIXES) as [
    keyof BonkoValidators,
    string,
  ][];
  return Object.fromEntries(
    entries.map(([role, suffix]) => [role, findValidator(blueprint, suffix)]),
  ) as BonkoValidators;
}

/** Apply parameters to a compiled validator, in Mesh's encoding. */
export function applyScript(
  compiledCode: string,
  params: Data[],
): PlutusScript {
  return {
    code: applyParamsToScript(compiledCode, params, "Mesh"),
    version: LANGUAGE_VERSION,
  };
}

/** The ledger script hash (policy id / stake credential) of a script. */
export function scriptHashOf(script: PlutusScript): string {
  return resolveScriptHash(script.code, script.version);
}

/** A script address, with optional stake credential. */
export function scriptAddressOf(
  script: PlutusScript,
  networkId: 0 | 1,
): string {
  return serializePlutusScript(script, undefined, networkId).address;
}

/** A script's reward address (its withdraw-0 account). */
export function rewardAddressOf(script: PlutusScript, networkId: 0 | 1): string {
  return serializeRewardAddress(scriptHashOf(script), true, networkId);
}

// --------------------------------------------------------------- Settings

export type SettingsDeployment = {
  script: PlutusScript;
  /** Settings NFT policy id; also the `settingsPolicy` treasury parameter. */
  policyId: string;
  address: string;
  nftUnit: string;
};

/** Derive the Settings script and its identifiers from deployment params. */
export function deriveSettings(
  validators: BonkoValidators,
  params: SettingsParams,
  networkId: 0 | 1,
): SettingsDeployment {
  const script = applyScript(validators.settings, settingsParamsToData(params));
  const policyId = scriptHashOf(script);
  return {
    script,
    policyId,
    address: scriptAddressOf(script, networkId),
    nftUnit: policyId + params.settingsTokenName,
  };
}

// --------------------------------------------------------------- Treasury

export type TreasuryDeployment = {
  script: PlutusScript;
  /** Script hash; the treasury NFT policy id and payment credential. */
  policyId: string;
  address: string;
  nftUnit: string;
  params: WalletParams;
};

/** Derive the smart-wallet (treasury) script and its identifiers. */
export function deriveTreasury(
  validators: BonkoValidators,
  params: WalletParams,
  networkId: 0 | 1,
): TreasuryDeployment {
  const script = applyScript(validators.smartWallet, walletParamsToData(params));
  const policyId = scriptHashOf(script);
  return {
    script,
    policyId,
    address: scriptAddressOf(script, networkId),
    nftUnit: policyId + params.walletTokenName,
    params,
  };
}

// --------------------------------------------------------------- Payroll policy

export type PayrollPolicyParams = {
  /** The treasury's script credential (payment credential). */
  wallet: Credential;
  walletTokenName: string;
  /** Per-spend net ADA outflow cap, in lovelace. */
  maxOutflow: number | bigint;
  /** Per-spend fee cap, in lovelace. */
  maxFee: number | bigint;
};

/**
 * Derive Bonko's composite payroll spender. It is parameterised by the
 * treasury script credential and the treasury NFT name, exactly as the
 * delegated-withdrawal framework expects, plus the two caps.
 */
export function derivePayrollPolicy(
  validators: BonkoValidators,
  params: PayrollPolicyParams,
  networkId: 0 | 1,
): PlutusScript {
  return applyScript(validators.payrollPolicy, [
    credentialToData(params.wallet),
    params.walletTokenName,
    params.maxOutflow,
    params.maxFee,
  ]);
}

// --------------------------------------------- Optional library validators

/** Derive the library's `full_recipient_allow_list` spender from our code. */
export function deriveFullRecipientAllowList(
  validators: BonkoValidators,
  params: FullRecipientAllowListParams,
): PlutusScript {
  return applyScript(
    validators.fullRecipientAllowList,
    fullRecipientAllowListParamsToData(params),
  );
}

/** Derive the library's `fee_cap` spender from our code. */
export function deriveFeeCap(
  validators: BonkoValidators,
  params: { wallet: Credential; walletTokenName: string; maxFee: number },
): PlutusScript {
  return applyScript(validators.feeCap, [
    credentialToData(params.wallet),
    params.walletTokenName,
    params.maxFee,
  ]);
}

/** Derive the library's `lovelace_spending_limit` spender from our code. */
export function deriveLovelaceSpendingLimit(
  validators: BonkoValidators,
  params: { wallet: Credential; walletTokenName: string; bound: number },
): PlutusScript {
  return applyScript(validators.lovelaceSpendingLimit, [
    credentialToData(params.wallet),
    params.walletTokenName,
    params.bound,
  ]);
}

// --------------------------------------------------------------- Utils

/**
 * Encode an output reference as Aiken's `OutputReference` data:
 * `Constr 0 [txHash: ByteArray, outputIndex: Int]`.
 */
export function outputReferenceData(ref: TxInput): Data {
  return mConStr0([ref.txHash, ref.outputIndex]);
}
