/**
 * Off-chain validation: the rules Bonko enforces before it builds anything.
 *
 * All money is integer lovelace. Cardano addresses are decoded, not
 * prefix-matched: a valid checksum, a payment credential, and the network the
 * transaction is built for. This is the boundary between the UI's "addr1..."
 * strings and the chain.
 */

import { deserializeAddress } from "@meshsdk/core";

export type Network = "preview" | "preprod" | "mainnet";

/** Cardano network id: 0 for test networks, 1 for mainnet. */
export function networkIdOf(network: Network): 0 | 1 {
  return network === "mainnet" ? 1 : 0;
}

/** The network implied by a bech32 Cardano address prefix. */
function networkIdFromAddress(address: string): 0 | 1 | null {
  if (/^(addr|stake)_test1/.test(address)) return 0;
  if (/^(addr|stake)1/.test(address)) return 1;
  return null;
}

export type AddressKind = "key" | "script" | "unknown";

export type AddressCheck = {
  ok: boolean;
  address: string;
  kind: AddressKind;
  networkId: 0 | 1 | null;
  keyHash?: string;
  scriptHash?: string;
  reason?: string;
};

/**
 * Validate one address against the expected network. Returning a reason rather
 * than throwing keeps CSV import useful: every bad row is reported, not just
 * the first.
 */
export function checkAddress(
  address: string,
  expectedNetworkId: 0 | 1,
): AddressCheck {
  const trimmed = address.trim();
  if (!trimmed) {
    return { ok: false, address: trimmed, kind: "unknown", networkId: null, reason: "Address is empty" };
  }

  let decoded: ReturnType<typeof deserializeAddress>;
  try {
    decoded = deserializeAddress(trimmed);
  } catch {
    return {
      ok: false,
      address: trimmed,
      kind: "unknown",
      networkId: null,
      reason: "Not a valid bech32 Cardano address (checksum or encoding)",
    };
  }

  const networkId = networkIdFromAddress(trimmed);
  if (networkId === null) {
    return {
      ok: false,
      address: trimmed,
      kind: "unknown",
      networkId: null,
      reason: "Unsupported address format (Byron addresses cannot receive payroll)",
    };
  }

  const isScript = Boolean(decoded.scriptHash);
  const keyHash = decoded.pubKeyHash || undefined;
  const scriptHash = decoded.scriptHash || undefined;

  if (!keyHash && !scriptHash) {
    return {
      ok: false,
      address: trimmed,
      kind: "unknown",
      networkId,
      reason: "Address has no payment credential",
    };
  }
  if (isScript) {
    return {
      ok: false,
      address: trimmed,
      kind: "script",
      networkId,
      scriptHash,
      reason: "Recipient is a script address; payroll pays key-controlled wallets",
    };
  }
  if (networkId !== expectedNetworkId) {
    return {
      ok: false,
      address: trimmed,
      kind: "key",
      networkId,
      keyHash,
      reason:
        expectedNetworkId === 1
          ? "Address is a testnet address; this build settles on mainnet"
          : "Address is a mainnet address; this build settles on a test network",
    };
  }

  return { ok: true, address: trimmed, kind: "key", networkId, keyHash };
}

// --------------------------------------------------------------- Money

const LOVELACE_DECIMALS = 6;

/**
 * Parse an ADA amount (number or decimal string) into integer lovelace without
 * floating-point error. Accepts at most 6 decimal places.
 */
export function adaToLovelace(ada: number | string): bigint {
  const text = typeof ada === "number" ? String(ada) : ada.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(text)) {
    throw new Error(`Invalid ADA amount: ${text}`);
  }
  const [whole = "0", fraction = ""] = text.split(".");
  const padded = fraction.padEnd(LOVELACE_DECIMALS, "0");
  return BigInt(whole) * 1_000_000n + BigInt(padded);
}

/** Format integer lovelace as a fixed 6-decimal ADA string. */
export function lovelaceToAda(lovelace: bigint): string {
  const sign = lovelace < 0n ? "-" : "";
  const abs = lovelace < 0n ? -lovelace : lovelace;
  const whole = abs / 1_000_000n;
  const fraction = (abs % 1_000_000n).toString().padStart(LOVELACE_DECIMALS, "0");
  return `${sign}${whole}.${fraction}`;
}

/** Format lovelace for display, trimming trailing zeros but keeping 2 dp. */
export function formatAda(lovelace: bigint): string {
  const raw = lovelaceToAda(lovelace);
  const [whole, fraction = ""] = raw.split(".");
  const trimmed = fraction.replace(/0+$/, "").padEnd(2, "0").slice(0, Math.max(2, fraction.replace(/0+$/, "").length));
  return `${whole}.${trimmed}`;
}

// --------------------------------------------------------------- Runs

export type RecipientInput = {
  /** Stable application id (person id, CSV row id). */
  id?: string;
  name?: string;
  address: string;
  /** ADA as a string; preferred, to preserve exactly what the user typed. */
  ada?: string;
  /** Or integer lovelace. */
  lovelace?: string | number | bigint;
};

export type NormalizedRecipient = {
  id?: string;
  name?: string;
  address: string;
  keyHash: string;
  lovelace: bigint;
};

export type RunValidation = {
  ok: boolean;
  errors: { index: number; id?: string; name?: string; field: string; reason: string }[];
  recipients: NormalizedRecipient[];
  totalLovelace: bigint;
  totalAda: string;
};

/**
 * Validate a payment run: addresses, network, positive integer amounts, and
 * duplicate recipients. `treasuryAddress` is rejected as a destination because
 * the treasury cannot pay itself.
 */
export function validateRun(
  recipients: RecipientInput[],
  options: {
    networkId: 0 | 1;
    treasuryAddress?: string;
  },
): RunValidation {
  const errors: RunValidation["errors"] = [];
  const normalized: NormalizedRecipient[] = [];
  const seen = new Map<string, number>();

  if (recipients.length === 0) {
    errors.push({ index: -1, field: "recipients", reason: "A run needs at least one recipient" });
  }

  recipients.forEach((recipient, index) => {
    const where = { index, id: recipient.id, name: recipient.name };
    const check = checkAddress(recipient.address, options.networkId);
    if (!check.ok || !check.keyHash) {
      errors.push({ ...where, field: "address", reason: check.reason ?? "Invalid address" });
      return;
    }

    if (options.treasuryAddress && check.address === options.treasuryAddress) {
      errors.push({ ...where, field: "address", reason: "The treasury cannot pay itself" });
      return;
    }

    let lovelace: bigint;
    try {
      if (recipient.lovelace !== undefined) {
        lovelace = BigInt(recipient.lovelace);
      } else if (recipient.ada !== undefined) {
        lovelace = adaToLovelace(recipient.ada);
      } else {
        throw new Error("No amount");
      }
    } catch {
      errors.push({ ...where, field: "amount", reason: "Amount is not a valid ADA value" });
      return;
    }

    if (lovelace <= 0n) {
      errors.push({ ...where, field: "amount", reason: "Amount must be greater than zero" });
      return;
    }

    const firstIndex = seen.get(check.address);
    if (firstIndex !== undefined) {
      errors.push({
        ...where,
        field: "address",
        reason: `Duplicate recipient: same address as row ${firstIndex + 1}`,
      });
      return;
    }
    seen.set(check.address, index);

    normalized.push({
      id: recipient.id,
      name: recipient.name,
      address: check.address,
      keyHash: check.keyHash,
      lovelace,
    });
  });

  const totalLovelace = normalized.reduce((sum, r) => sum + r.lovelace, 0n);
  return {
    ok: errors.length === 0,
    errors,
    recipients: normalized,
    totalLovelace,
    totalAda: lovelaceToAda(totalLovelace),
  };
}

/** A batch of recipients that fits one transaction. */
export type Batch = {
  index: number;
  recipients: NormalizedRecipient[];
  totalLovelace: bigint;
};

/**
 * Split a run into transaction-sized batches. Cardano's max transaction size
 * is a protocol parameter (currently 16 KiB); an ADA-only output is about
 * 60-70 bytes at the CBOR level, plus a change output, collateral and
 * witnesses. We reserve a safety margin rather than promise an exact size.
 */
export function planBatches(
  recipients: NormalizedRecipient[],
  options: { maxTxSizeBytes?: number; bytesPerOutput?: number; reserveBytes?: number } = {},
): Batch[] {
  const maxTxSize = options.maxTxSizeBytes ?? 16_384;
  const perOutput = options.bytesPerOutput ?? 72;
  const reserve = options.reserveBytes ?? 1_200;
  const usable = Math.max(1, Math.floor((maxTxSize - reserve) / perOutput));
  const batches: Batch[] = [];
  for (let i = 0; i < recipients.length; i += usable) {
    const slice = recipients.slice(i, i + usable);
    batches.push({
      index: batches.length,
      recipients: slice,
      totalLovelace: slice.reduce((sum, r) => sum + r.lovelace, 0n),
    });
  }
  return batches;
}

// --------------------------------------------------------------- Explorer

/** Explorer link for a transaction on the configured network. */
export function explorerTxUrl(network: Network, txHash: string): string {
  if (network === "mainnet") return `https://cardanoscan.io/transaction/${txHash}`;
  if (network === "preprod") return `https://preprod.cardanoscan.io/transaction/${txHash}`;
  return `https://preview.cardanoscan.io/transaction/${txHash}`;
}
