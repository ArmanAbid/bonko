/**
 * Node-only helpers: environment, chain provider, blueprint, builder.
 *
 * The shared root `.env` is the connection seam. This module reacts to the
 * presence of a key, never to which tool wrote it:
 *
 *   1. `UTXO_RPC_URL`        → a UTxO RPC (u5c) service
 *   2. `INDEXER_URL`         → a local devnet (Yaci, Blockfrost-compatible)
 *   3. `BLOCKFROST_API_KEY`  → Blockfrost-compatible endpoint
 *      / `DEMETER_API_KEY`   → Demeter's Blockfrost-compatible endpoint
 *   4. `KOIOS_TOKEN`         → Koios (public fallback; needs a free token)
 *
 * `blueprint/plutus.json` is the on-chain → off-chain contract. It may be
 * absent, and consumers must degrade gracefully: `loadBlueprint` returns a
 * helpful error instead of crashing the process at import time.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";
import {
  BlockfrostProvider,
  customNetwork,
  deserializeAddress,
  KoiosProvider,
  type NetworkInput,
  type Provider,
  TxBuilder,
  YaciProvider,
} from "@meshsdk/core";

import { type Blueprint, getValidators, type BonkoValidators } from "./contract.js";
import { UtxoRpcProvider } from "./u5c.js";
import { networkIdOf, type Network } from "./validate.js";

const NETWORKS: Network[] = ["preview", "preprod", "mainnet"];

export type ProviderKind = "u5c" | "yaci" | "blockfrost" | "koios";

export type ProviderConfig =
  | { kind: "u5c"; url: string; headers?: Record<string, string>; network?: Network }
  | { kind: "yaci"; url: string; adminUrl?: string }
  | { kind: "blockfrost"; url: string }
  | { kind: "koios"; network: Network };

export type BonkoEnv = {
  network: Network;
  networkId: 0 | 1;
  provider: ProviderConfig;
  blueprintPath?: string;
  /** Present only when a backend signer was explicitly configured. */
  mnemonic?: string[];
};

export type EnvResult =
  | { ok: true; env: BonkoEnv }
  | { ok: false; missing: string[] };

/** Demeter's Blockfrost-compatible API, keyed in the hostname. */
export function demeterUrl(network: Network, apiKey: string): string {
  return `https://${apiKey}.cardano-${network}.blockfrost-m1.demeter.run/api/v0`;
}

/**
 * Load configuration from the environment. Reads the shared `../.env` and a
 * gitignored `.env.local` without overriding variables already set.
 */
export function loadEnv(envFiles = ["../.env", ".env.local", ".env"]): EnvResult {
  for (const path of envFiles) {
    if (existsSync(path)) loadDotenv({ path, override: false });
  }

  const network = (process.env.CARDANO_NETWORK ?? "preview") as Network;
  if (!NETWORKS.includes(network)) {
    return {
      ok: false,
      missing: [`CARDANO_NETWORK must be one of ${NETWORKS.join("|")}`],
    };
  }

  const provider = resolveProviderConfig(network);
  if ("missing" in provider) return { ok: false, missing: provider.missing };

  const mnemonicRaw = process.env.MNEMONIC?.trim();
  return {
    ok: true,
    env: {
      network,
      networkId: networkIdOf(network),
      provider: provider.config,
      blueprintPath: process.env.BLUEPRINT_PATH?.trim() || undefined,
      ...(mnemonicRaw ? { mnemonic: mnemonicRaw.split(/\s+/) } : {}),
    },
  };
}

function resolveProviderConfig(
  network: Network,
): { config: ProviderConfig } | { missing: string[] } {
  const u5cUrl = process.env.UTXO_RPC_URL?.trim();
  if (u5cUrl) {
    return {
      config: {
        kind: "u5c",
        url: withScheme(u5cUrl),
        headers: parseHeaders(process.env.UTXO_RPC_HEADERS, process.env.UTXO_RPC_API_KEY),
        network,
      },
    };
  }

  const indexerUrl = process.env.INDEXER_URL?.trim();
  if (indexerUrl) {
    const adminUrl = process.env.YACI_ADMIN_URL?.trim();
    return {
      config: { kind: "yaci", url: indexerUrl, ...(adminUrl ? { adminUrl } : {}) },
    };
  }

  const blockfrost = process.env.BLOCKFROST_API_KEY?.trim();
  if (blockfrost) {
    return { config: { kind: "blockfrost", url: blockfrostEndpoint(blockfrost) } };
  }

  const demeter = process.env.DEMETER_API_KEY?.trim();
  if (demeter) {
    return { config: { kind: "blockfrost", url: demeterUrl(network, demeter) } };
  }

  // Public fallback: reads work unauthenticated but rate-limited; building a
  // transaction needs protocol parameters, which Koios only serves with a free
  // `KOIOS_TOKEN`. A devnet or a claimed organizer port takes precedence above.
  return { config: { kind: "koios", network } };
}

/**
 * gRPC/HTTP endpoints are often written as a bare host (`host:443`). Node's
 * fetch and Connect transports need a scheme, so add `https://` when missing.
 */
function withScheme(value: string): string {
  const trimmed = value.replace(/\/+$/, "");
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** A Blockfrost project id (preprod...) or a full private URL. */
function blockfrostEndpoint(key: string): string {
  if (/^https?:\/\//.test(key)) return key.replace(/\/+$/, "");
  return `https://cardano-${key.split(".")[0]}.blockfrost.io/api/v0`;
}

function koiosNetwork(network: Network): "api" | "preview" | "preprod" {
  return network === "mainnet" ? "api" : network;
}

function parseHeaders(
  json: string | undefined,
  apiKey: string | undefined,
): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  if (json?.trim()) {
    try {
      Object.assign(headers, JSON.parse(json));
    } catch {
      throw new Error("UTXO_RPC_HEADERS must be a JSON object");
    }
  }
  if (apiKey?.trim()) headers["dmtr-api-key"] = apiKey.trim();
  return Object.keys(headers).length > 0 ? headers : undefined;
}

/** Construct the chain provider described by the resolved environment. */
export function createProvider(config: ProviderConfig): Provider {
  switch (config.kind) {
    case "u5c":
      return new UtxoRpcProvider({
        url: config.url,
        ...(config.headers ? { headers: config.headers } : {}),
        network: config.network,
      });
    case "yaci":
      return config.adminUrl
        ? new YaciProvider(config.url, config.adminUrl)
        : new YaciProvider(config.url);
    case "blockfrost":
      return new BlockfrostProvider(config.url);
    case "koios": {
      // Mesh sets `Authorization: Bearer <token>` whenever the second argument
      // is a string, including "". Koios answers an empty bearer with 403, so
      // pass the token only when there is one.
      const token = process.env.KOIOS_TOKEN?.trim();
      return token
        ? new KoiosProvider(koiosNetwork(config.network), token)
        : new KoiosProvider(koiosNetwork(config.network));
    }
  }
}

/**
 * The network to build for. A local devnet restarts with a new genesis, so its
 * slot clock is read from the indexer rather than assumed.
 */
export async function resolveNetwork(
  env: BonkoEnv,
  provider: Provider,
): Promise<NetworkInput> {
  if (env.provider.kind !== "yaci") return env.network;

  let slotLengthMs = 1000;
  let epochLength = 432000;
  let magic: number | undefined;
  try {
    const genesis = await (provider as unknown as { get(path: string): Promise<Record<string, unknown>> }).get("genesis");
    if (Number(genesis?.slot_length) > 0) slotLengthMs = Number(genesis.slot_length) * 1000;
    if (Number(genesis?.epoch_length) > 0) epochLength = Number(genesis.epoch_length);
    if (Number.isSafeInteger(genesis?.network_magic)) magic = genesis.network_magic as number;
  } catch {
    // No genesis endpoint (Yaci Store): keep the devnet default.
  }
  const block = await (provider as unknown as { get(path: string): Promise<Record<string, unknown>> }).get("blocks/latest");
  const slot = Number(block?.slot);
  const time = Number(block?.time);
  if (!Number.isFinite(slot) || !Number.isFinite(time)) {
    throw new Error("The devnet returned no latest block to derive its slot timing");
  }
  return customNetwork({
    name: "devnet",
    magic,
    systemStart: time * 1000 - slot * slotLengthMs,
    slotLengthMs,
    epochLength,
  });
}

/** A builder wired to the provider and network. */
export async function createTxBuilder(
  env: BonkoEnv,
  provider: Provider,
): Promise<TxBuilder> {
  return new TxBuilder({ network: await resolveNetwork(env, provider), provider });
}

// --------------------------------------------------------------- Blueprint

/** Candidate blueprint locations, in priority order. */
export function blueprintCandidates(explicit?: string): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [
    ...(explicit ? [resolve(explicit)] : []),
    resolve(process.cwd(), "blueprint/plutus.json"),
    resolve(process.cwd(), "../blueprint/plutus.json"),
    resolve(here, "../../blueprint/plutus.json"),
    resolve(here, "../../../blueprint/plutus.json"),
  ];
}

export type BlueprintResult =
  | { ok: true; path: string; blueprint: Blueprint; validators: BonkoValidators }
  | { ok: false; error: string; searched: string[] };

/**
 * Read the on-chain blueprint. Never throws on a missing file: callers get a
 * result they can turn into a 503 with build instructions.
 */
export function loadBlueprint(explicit?: string): BlueprintResult {
  const searched = blueprintCandidates(explicit);
  for (const path of searched) {
    if (!existsSync(path)) continue;
    try {
      const blueprint = JSON.parse(readFileSync(path, "utf-8")) as Blueprint;
      return { ok: true, path, blueprint, validators: getValidators(blueprint) };
    } catch (error) {
      return {
        ok: false,
        error: `Could not read ${path}: ${error instanceof Error ? error.message : String(error)}`,
        searched,
      };
    }
  }
  return {
    ok: false,
    error:
      "No blueprint found. Build the on-chain component first: " +
      "cd on-chain && aiken build && cp plutus.json ../blueprint/plutus.json",
    searched,
  };
}

// --------------------------------------------------------------- Addresses

/** Payment key hash of a key-controlled address, or null. */
export function keyHashOfAddress(address: string): string | null {
  try {
    const decoded = deserializeAddress(address);
    return decoded.pubKeyHash || null;
  } catch {
    return null;
  }
}

/** Fund an address from a local Yaci devnet's faucet. Amount is in ADA. */
export async function topupOnDevnet(
  provider: Provider,
  address: string,
  ada: string,
): Promise<boolean> {
  if (provider instanceof YaciProvider) {
    await provider.addressTopup(address, ada);
    return true;
  }
  return false;
}
