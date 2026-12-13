/**
 * The chain boundary.
 *
 * Everything here is lazy: constructing the service reads the shared `.env`
 * and the blueprint, but does not open a network socket. Routes that never need
 * the chain (health, state, validation) keep working when a provider is down or
 * `blueprint/plutus.json` has not been built yet.
 *
 * The provider precedence is the off-chain library's: `UTXO_RPC_URL` →
 * `INDEXER_URL` → Blockfrost/Demeter → public Koios. A local devnet therefore
 * takes over as soon as its `dev` writes `INDEXER_URL` into the root `.env`.
 */

import {
  deserializeAddress,
  type NetworkInput,
  type Provider,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";

import {
  blueprintCandidates,
  createProvider,
  keyHashOfAddress,
  loadBlueprint,
  loadEnv,
  resolveNetwork,
  topupOnDevnet,
  type BonkoEnv,
  type BlueprintResult,
  type EnvResult,
} from "bonko-off-chain/node";
import { checkAddress, lovelaceOf, subtractLovelace } from "bonko-off-chain";
import type { Network } from "bonko-off-chain";

import { badRequest, unavailable } from "./errors.js";

export type ChainTip = {
  height: number | null;
  slot: number | null;
  time: number | null;
  hash: string | null;
};

export type ChainStatus = {
  env: { ok: true } | { ok: false; missing: string[] };
  blueprint:
    | { ok: true; path: string }
    | { ok: false; error: string; searched: string[] };
  network: Network | null;
  networkId: 0 | 1 | null;
  provider: "u5c" | "yaci" | "blockfrost" | "koios" | null;
};

export type BalanceSummary = {
  address: string;
  lovelace: string;
  ada: string;
  utxoCount: number;
  assets: { unit: string; quantity: string }[];
};

/**
 * Where a submitted transaction stands.
 *
 * `confirmations` counts blocks on top of the one that included it, including
 * that block: a transaction in the tip block has 1. A hash the provider has not
 * seen yet is reported as `found: false` rather than an error — a transaction
 * sits in the mempool for a while before it lands.
 */
export type TxStatus = {
  hash: string;
  found: boolean;
  blockHeight: number | null;
  blockHash: string | null;
  confirmations: number;
  confirmed: boolean;
  tipHeight: number | null;
};

export type UtxoSummary = {
  txHash: string;
  outputIndex: number;
  address: string;
  lovelace: string;
  assets: { unit: string; quantity: string }[];
  hasDatum: boolean;
  hasScript: boolean;
};

function lovelaceToAda(lovelace: bigint): string {
  const whole = lovelace / 1_000_000n;
  const fraction = (lovelace % 1_000_000n).toString().padStart(6, "0");
  return `${whole}.${fraction}`;
}

function mergeAssets(utxos: UTxO[]): { unit: string; quantity: string }[] {
  const totals = new Map<string, bigint>();
  for (const utxo of utxos) {
    for (const asset of utxo.output.amount) {
      totals.set(asset.unit, (totals.get(asset.unit) ?? 0n) + BigInt(asset.quantity));
    }
  }
  return [...totals.entries()]
    .filter(([, quantity]) => quantity !== 0n)
    .map(([unit, quantity]) => ({ unit, quantity: quantity.toString() }))
    .sort((a, b) => (a.unit === "lovelace" ? -1 : b.unit === "lovelace" ? 1 : 0));
}

/** A provider whose genesis is available can tell us its slot clock. */
export class ChainService {
  readonly env: EnvResult;
  readonly blueprint: BlueprintResult;

  private providerInstance: Provider | null = null;
  private networkPromise: Promise<NetworkInput> | null = null;

  constructor() {
    this.env = loadEnv();
    this.blueprint = loadBlueprint(this.env.ok ? this.env.env.blueprintPath : undefined);
  }

  /** Re-read `.env` and the blueprint (used by the reload endpoint / dev). */
  reload(): void {
    const env = loadEnv();
    const blueprint = loadBlueprint(env.ok ? env.env.blueprintPath : undefined);
    (this as { env: EnvResult }).env = env;
    (this as { blueprint: BlueprintResult }).blueprint = blueprint;
    this.providerInstance = null;
    this.networkPromise = null;
  }

  get envReady(): boolean {
    return this.env.ok;
  }

  get blueprintReady(): boolean {
    return this.blueprint.ok;
  }

  get network(): Network | null {
    return this.env.ok ? this.env.env.network : null;
  }

  get networkId(): 0 | 1 {
    if (!this.env.ok) throw unavailable("Chain environment is not configured", this.env.missing);
    return this.env.env.networkId;
  }

  get providerKind(): "u5c" | "yaci" | "blockfrost" | "koios" | null {
    return this.env.ok ? this.env.env.provider.kind : null;
  }

  requireEnv(): BonkoEnv {
    if (!this.env.ok) {
      throw unavailable(
        "Chain environment is not configured",
        { missing: this.env.missing },
      );
    }
    return this.env.env;
  }

  requireBlueprint(): Extract<BlueprintResult, { ok: true }> {
    if (!this.blueprint.ok) {
      throw unavailable(this.blueprint.error, {
        searched: this.blueprint.searched,
        build: "cd on-chain && aiken build && cp plutus.json ../blueprint/plutus.json",
      });
    }
    return this.blueprint;
  }

  provider(): Provider {
    this.requireEnv();
    if (!this.providerInstance) {
      this.providerInstance = createProvider(this.requireEnv().provider);
    }
    return this.providerInstance;
  }

  /** A fresh builder per transaction: one builder object is one body. */
  async builder(): Promise<TxBuilder> {
    const env = this.requireEnv();
    const provider = this.provider();
    const network = await this.networkInput(env, provider);
    return new TxBuilder({ network, provider });
  }

  /**
   * Koios' tip, read over its own HTTP API.
   *
   * Mesh's Koios provider implements `fetchLatestBlock` as
   * `fetchBlockInfo(tip.hash)` but never defines `fetchBlockInfo` on the Koios
   * class, so the call always throws. Reading `/tip` here keeps confirmation
   * depth working on the public provider Bonko ships with.
   */
  private async koiosTip(): Promise<ChainTip | null> {
    const env = this.requireEnv();
    if (env.provider.kind !== "koios") return null;
    const host = env.network === "mainnet" ? "api" : env.network;
    const token = process.env.KOIOS_TOKEN?.trim();
    const response = await fetch(`https://${host}.koios.rest/api/v1/tip`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const rows = (await response.json()) as {
      hash?: string;
      abs_slot?: number;
      block_height?: number;
      block_time?: number;
    }[];
    const row = rows[0];
    if (!row?.hash) return null;
    return {
      height: typeof row.block_height === "number" ? row.block_height : null,
      slot: typeof row.abs_slot === "number" ? row.abs_slot : null,
      time: typeof row.block_time === "number" ? row.block_time : null,
      hash: row.hash,
    };
  }

  async tip(): Promise<ChainTip | null> {
    try {
      if (this.providerKind === "koios") {
        const koios = await this.koiosTip();
        if (koios) return koios;
      }
      const provider = this.provider();
      if (typeof provider.fetchLatestBlock === "function") {
        const block = await provider.fetchLatestBlock();
        return {
          height: typeof block.height === "number" ? block.height : null,
          slot: Number(block.slot) || null,
          time: Number(block.time) || null,
          hash: block.hash ?? null,
        };
      }
      const block = (await (
        provider as unknown as { get(path: string): Promise<Record<string, unknown>> }
      ).get("blocks/latest")) as Record<string, unknown> | null;
      return block
        ? {
            height: Number.isSafeInteger(block.height) ? Number(block.height) : null,
            slot: Number(block.slot) || null,
            time: Number(block.time) || null,
            hash: typeof block.hash === "string" ? block.hash : null,
          }
        : null;
    } catch {
      return null;
    }
  }

  /** Validate only that the string decodes as a Cardano address. */
  assertAddress(address: string): string {
    const trimmed = address.trim();
    if (!trimmed) throw badRequest("An address is required");
    try {
      deserializeAddress(trimmed);
    } catch {
      throw badRequest(`Not a valid Cardano address: ${trimmed}`);
    }
    return trimmed;
  }

  /**
   * A payer address must be a key-controlled address on the backend's network.
   * A mainnet wallet connected to a preprod workspace must fail early.
   */
  assertPayer(address: string): string {
    const check = checkAddress(address, this.networkId);
    if (!check.ok) throw badRequest(check.reason ?? "Not a usable payer address");
    if (check.kind !== "key") throw badRequest("The payer must be a key-controlled wallet address");
    return check.address ?? address.trim();
  }

  /** A key-controlled address's payment key hash, or null for script addresses. */
  keyHashOf(address: string): string | null {
    return keyHashOfAddress(this.assertAddress(address));
  }

  async utxosAt(address: string): Promise<UTxO[]> {
    return this.provider().fetchAddressUTxOs(this.assertAddress(address));
  }

  /** UTxOs carrying one unit, e.g. a treasury or settings NFT. */
  async utxosWithUnit(address: string, unit: string): Promise<UTxO[]> {
    return this.provider().fetchAddressUTxOs(this.assertAddress(address), unit);
  }

  async balance(address: string): Promise<BalanceSummary> {
    const utxos = await this.utxosAt(address);
    const lovelace = utxos.reduce((sum, utxo) => sum + lovelaceOf(utxo.output.amount), 0n);
    return {
      address,
      lovelace: lovelace.toString(),
      ada: lovelaceToAda(lovelace),
      utxoCount: utxos.length,
      assets: mergeAssets(utxos),
    };
  }

  /**
   * How deep a transaction is, in blocks.
   *
   * A hash can be submitted and not yet indexed, so "the provider has not seen
   * it" is a normal answer, not a failure. An actual provider outage must stay
   * distinguishable: the tip is fetched too, and when that also fails the call
   * throws, because "0 confirmations" from a broken provider would be a lie.
   */
  async txStatus(hash: string): Promise<TxStatus> {
    const clean = hash.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(clean)) {
      throw badRequest(`"${hash}" is not a 32-byte transaction hash`);
    }

    const tip = await this.tip();
    if (!tip) throw unavailable("The chain provider did not answer; confirmations are unknown");

    const provider = this.provider() as Provider & {
      fetchTxInfo?: (hash: string) => Promise<Record<string, unknown> | undefined>;
    };
    if (typeof provider.fetchTxInfo !== "function") {
      throw unavailable("The configured provider cannot read transactions; use Koios or Blockfrost");
    }

    let info: Record<string, unknown> | undefined;
    try {
      info = await provider.fetchTxInfo(clean);
    } catch {
      // Koios answers an unknown hash with an empty list, which Mesh turns into
      // a parse error. Treat that as "not indexed yet"; a real outage already
      // showed up above when the tip was read.
      info = undefined;
    }

    const rawHeight = info ? (info.blockHeight ?? info.block_height) : undefined;
    const blockHeight =
      typeof rawHeight === "number"
        ? rawHeight
        : typeof rawHeight === "string" && /^\d+$/.test(rawHeight)
          ? Number(rawHeight)
          : null;
    const blockHash = info && typeof info.block === "string" ? info.block : null;
    const found = blockHeight !== null;
    const confirmations =
      found && tip.height !== null ? Math.max(1, tip.height - blockHeight + 1) : 0;

    return {
      hash: clean,
      found,
      blockHeight,
      blockHash,
      confirmations,
      confirmed: found && confirmations >= 1,
      tipHeight: tip.height,
    };
  }

  summarizeUtxos(utxos: UTxO[]): UtxoSummary[] {
    return utxos.map((utxo) => ({
      txHash: utxo.input.txHash,
      outputIndex: utxo.input.outputIndex,
      address: utxo.output.address,
      lovelace: lovelaceOf(utxo.output.amount).toString(),
      assets: utxo.output.amount,
      hasDatum: Boolean(utxo.output.plutusData || utxo.output.dataHash),
      hasScript: Boolean(utxo.output.scriptRef),
    }));
  }

  /** Add ADA from a local Yaci faucet. Returns false when not on a devnet. */
  async topup(address: string, ada: string): Promise<boolean> {
    return topupOnDevnet(this.provider(), this.assertAddress(address), ada);
  }

  /** Leave at least this much lovelace in a treasury continuation output. */
  static readonly MIN_TREASURY_LOVELACE = 5_000_000n;

  /** How much ADA a treasury can pay out while keeping the NFT UTxO above min. */
  spendableLovelace(treasuryAmount: { unit: string; quantity: string }[]): bigint {
    const available = lovelaceOf(treasuryAmount);
    const spare = available - ChainService.MIN_TREASURY_LOVELACE;
    return spare > 0n ? spare : 0n;
  }

  /** Remove lovelace while preserving the NFT; throws when insufficient. */
  remainder(treasuryAmount: { unit: string; quantity: string }[], payout: bigint) {
    return subtractLovelace(treasuryAmount, payout);
  }

  status(): ChainStatus {
    return {
      env: this.env.ok
        ? { ok: true }
        : { ok: false, missing: this.env.missing },
      blueprint: this.blueprint.ok
        ? { ok: true, path: this.blueprint.path }
        : {
            ok: false,
            error: this.blueprint.error,
            searched: this.blueprint.searched,
          },
      network: this.network,
      networkId: this.env.ok ? this.env.env.networkId : null,
      provider: this.providerKind,
    };
  }

  private networkInput(env: BonkoEnv, provider: Provider): Promise<NetworkInput> {
    this.networkPromise ??= resolveNetwork(env, provider);
    return this.networkPromise;
  }
}

export { blueprintCandidates };
