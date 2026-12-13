/**
 * JSON-safe views of the chain's objects.
 *
 * `JSON.stringify` refuses `bigint`, and Mesh returns lovelace and fees as
 * `bigint`. Every route that returns chain data goes through here so the wire
 * format is stable: lovelace is a decimal string, ADA is a 6-decimal string.
 */

import type { BuiltTx } from "@meshsdk/core";
import { addVKeyWitnessSetToTransaction, resolveTxHash } from "@meshsdk/core-cst";

import { lovelaceToAda } from "bonko-off-chain";
import type { RunValidation } from "bonko-off-chain";

import { badRequest } from "./errors.js";

function ada(lovelace: bigint): string {
  return lovelaceToAda(lovelace);
}

function assetsOf(value: Record<string, bigint>) {
  return Object.entries(value)
    .filter(([, quantity]) => quantity !== 0n)
    .map(([unit, quantity]) => ({ unit, quantity: quantity.toString() }));
}

function inputView(utxo: BuiltTx["inputs"][number]) {
  return {
    txHash: utxo.txHash,
    outputIndex: utxo.outputIndex,
    address: utxo.address,
    lovelace: utxo.value.lovelace.toString(),
  };
}

/** A transaction the review screen can render, plus the CBOR to sign. */
export function txSummary(built: BuiltTx) {
  return {
    hash: built.txHash,
    tx: built.tx,
    fee: built.fee.toString(),
    feeAda: ada(built.fee),
    network: built.network,
    inputs: built.inputs.map(inputView),
    selectedInputs: built.selectedInputs.map(inputView),
    outputs: built.outputs.map((output) => ({
      txHash: output.txHash,
      outputIndex: output.outputIndex,
      address: output.address,
      lovelace: output.value.lovelace.toString(),
      ada: ada(output.value.lovelace),
      assets: assetsOf(output.value as unknown as Record<string, bigint>),
      change: Boolean(output.change),
      label: output.label ?? null,
    })),
    change: built.change.map((output) => ({
      txHash: output.txHash,
      outputIndex: output.outputIndex,
      address: output.address,
      lovelace: output.value.lovelace.toString(),
    })),
    signers: built.signers.keyHashes,
    warnings: built.warnings.map((warning) => ({
      code: warning.code,
      message: warning.message,
    })),
    validity: built.validity ?? null,
  };
}

/** The hash of a signed transaction's body, used to prove it is the built one. */
export function bodyHash(cbor: string): string {
  const trimmed = cbor.trim();
  if (!trimmed || trimmed.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(trimmed)) {
    throw badRequest("Signed transaction must be CBOR hex");
  }
  try {
    return resolveTxHash(trimmed).toLowerCase();
  } catch (error) {
    throw badRequest(
      `Could not decode the signed transaction: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

/**
 * Merge a CIP-30 witness set into the transaction the backend built. The body
 * cannot change: the submit route still compares its hash to the stored build.
 */
export function mergeWitnessSet(tx: string, witnessSet: string): string {
  const trimTx = tx.trim();
  const trimWitness = witnessSet.trim();
  if (!/^[0-9a-fA-F]+$/.test(trimWitness) || trimWitness.length % 2 !== 0) {
    throw badRequest("The wallet signature must be CBOR hex");
  }
  try {
    return addVKeyWitnessSetToTransaction(trimTx, trimWitness);
  } catch (error) {
    throw badRequest(
      `Could not attach the wallet signature: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

/** A validation result with all money as strings. */
export function validationView(validation: RunValidation) {
  return {
    ok: validation.ok,
    errors: validation.errors,
    recipients: validation.recipients.map((recipient) => ({
      ...recipient,
      lovelace: recipient.lovelace.toString(),
      ada: lovelaceToAda(recipient.lovelace),
    })),
    totalLovelace: validation.totalLovelace.toString(),
    totalAda: validation.totalAda,
  };
}

/** An explorer URL for a transaction on the configured network. */
export function explorerUrl(network: string, txHash: string): string {
  if (network === "mainnet") return `https://cardanoscan.io/transaction/${txHash}`;
  return `https://${network}.cardanoscan.io/transaction/${txHash}`;
}
