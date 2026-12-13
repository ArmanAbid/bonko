/**
 * A UTxO RPC (u5c) provider for Mesh.
 *
 * `@meshsdk/provider`'s `U5CProvider` pins `@utxorpc/sdk@0.6.x`. Recent u5c
 * services (Demeter's `utxorpc-m1`, for one) encode protocol amounts as the
 * current `cardano.BigInt` message instead of a bare `uint64`. The old client
 * decodes those length-delimited fields as varints, so fees, deposits and the
 * UTxO set come back as nonsense ("premature EOF", `minFeeB: 4`, …).
 *
 * This adapter talks to the current SDK directly and maps its data into the
 * Mesh shapes the builder, the treasury code and the backend already use. It
 * implements only what u5c offers: UTxOs, parameters, cost models, evaluation
 * and submission. History, asset metadata and stake accounts stay unsupported,
 * as they are not part of the protocol.
 */

import cbor from "cbor";

import { castProtocol } from "@meshsdk/common";
import type {
  IFetcher,
  IEvaluator,
  IListener,
  ISubmitter,
  Protocol,
  UTxO,
} from "@meshsdk/common";
import {
  Address,
  HexBlob,
  deserializePlutusScript,
} from "@meshsdk/core-cst";
import {
  CardanoQueryClient,
  CardanoSubmitClient,
  CardanoSyncClient,
  type CardanoUtxo,
} from "@utxorpc/sdk";

export type UtxoRpcOptions = {
  url: string;
  headers?: Record<string, string>;
  /** The public network the endpoint serves, when known. */
  network?: string;
};

type RpcBig = bigint | number | string | { bigInt?: { value?: unknown; case?: string }; value?: unknown; int?: unknown };

/**
 * Read a u5c `BigInt` whether it arrives as a bare scalar (older services),
 * the current `{ bigInt: { case: "int", value } }` oneof, or a plain message.
 */
function bigIntOf(value: RpcBig | undefined | null): bigint | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return Number.isFinite(value) ? BigInt(Math.trunc(value)) : undefined;
  if (typeof value === "string") {
    try {
      return BigInt(value);
    } catch {
      return undefined;
    }
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const inner = record.bigInt as { value?: unknown; case?: string } | undefined;
    if (inner?.case === "int" && typeof inner.value === "bigint") return inner.value;
    const raw = inner?.value ?? record.value ?? record.int;
    if (typeof raw === "bigint") return raw;
    if (typeof raw === "number" && Number.isFinite(raw)) return BigInt(Math.trunc(raw));
    if (typeof raw === "string") {
      try {
        return BigInt(raw);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function numberOf(value: RpcBig | undefined): number | undefined {
  const parsed = bigIntOf(value);
  return parsed === undefined ? undefined : Number(parsed);
}

function bigIntString(value: RpcBig | undefined): string {
  return (bigIntOf(value) ?? 0n).toString();
}

function hexOf(bytes: Uint8Array | undefined): string {
  return bytes ? Buffer.from(bytes).toString("hex") : "";
}

function bytesOfHex(hex: string): Uint8Array<ArrayBuffer> {
  const buffer = Buffer.from(hex, "hex");
  const bytes = new Uint8Array(buffer.length);
  bytes.set(buffer);
  return bytes;
}

function ratio(value: { numerator?: number; denominator?: number } | undefined): number | undefined {
  if (!value || !value.denominator || value.numerator === undefined) return undefined;
  return value.numerator / value.denominator;
}

function utxosToAssets(utxos: UTxO[]): Record<string, string> {
  const totals = new Map<string, bigint>();
  for (const utxo of utxos) {
    for (const asset of utxo.output.amount) {
      totals.set(asset.unit, (totals.get(asset.unit) ?? 0n) + BigInt(asset.quantity));
    }
  }
  return Object.fromEntries([...totals].map(([unit, quantity]) => [unit, quantity.toString()]));
}

const REDEEMER_TAGS: Record<number, "SPEND" | "MINT" | "CERT" | "REWARD" | "VOTE" | "PROPOSE"> = {
  1: "SPEND",
  2: "MINT",
  3: "CERT",
  4: "REWARD",
  5: "VOTE",
  6: "PROPOSE",
};

export class UtxoRpcProvider implements IFetcher, ISubmitter, IEvaluator, IListener {
  readonly network?: string;

  private readonly query: CardanoQueryClient;
  private readonly submit: CardanoSubmitClient;
  private readonly sync: CardanoSyncClient;
  private paramsCache: Protocol | null = null;
  private costModelsCache: number[][] | null = null;

  constructor(options: UtxoRpcOptions) {
    this.network = options.network;
    const client = { uri: options.url, headers: options.headers };
    this.query = new CardanoQueryClient(client);
    this.submit = new CardanoSubmitClient(client);
    this.sync = new CardanoSyncClient(client);
  }

  async fetchProtocolParameters(_epoch?: number): Promise<Protocol> {
    if (!this.paramsCache) {
      const rpc = await this.query.readParams();
      const data: Partial<Record<keyof Protocol, unknown>> = {
        epoch: 0,
        minFeeA: numberOf(rpc.minFeeCoefficient),
        minFeeB: numberOf(rpc.minFeeConstant),
        maxBlockSize: numberOf(rpc.maxBlockBodySize),
        maxTxSize: numberOf(rpc.maxTxSize),
        maxBlockHeaderSize: numberOf(rpc.maxBlockHeaderSize),
        keyDeposit: numberOf(rpc.stakeKeyDeposit),
        poolDeposit: numberOf(rpc.poolDeposit),
        decentralisation: 0,
        minPoolCost: bigIntString(rpc.minPoolCost),
        priceMem: ratio(rpc.prices?.memory),
        priceStep: ratio(rpc.prices?.steps),
        maxTxExMem: bigIntString(rpc.maxExecutionUnitsPerTransaction?.memory),
        maxTxExSteps: bigIntString(rpc.maxExecutionUnitsPerTransaction?.steps),
        maxBlockExMem: bigIntString(rpc.maxExecutionUnitsPerBlock?.memory),
        maxBlockExSteps: bigIntString(rpc.maxExecutionUnitsPerBlock?.steps),
        maxValSize: numberOf(rpc.maxValueSize),
        collateralPercent: numberOf(rpc.collateralPercentage),
        maxCollateralInputs: numberOf(rpc.maxCollateralInputs),
        coinsPerUtxoSize: numberOf(rpc.coinsPerUtxoByte),
        minFeeRefScriptCostPerByte: ratio(rpc.minFeeScriptRefCostPerByte),
      };
      for (const key of Object.keys(data) as (keyof Protocol)[]) {
        if (data[key] === undefined) delete data[key];
      }
      this.paramsCache = castProtocol(data);
    }
    return this.paramsCache;
  }

  async fetchCostModels(_epoch?: number): Promise<number[][]> {
    if (!this.costModelsCache) {
      const rpc = await this.query.readParams();
      const model = (entry: { values?: RpcBig[] } | undefined): number[] => {
        if (!entry?.values) return [];
        return entry.values.map((value) => numberOf(value) ?? 0);
      };
      this.costModelsCache = [
        model(rpc.costModels?.plutusV1),
        model(rpc.costModels?.plutusV2),
        model(rpc.costModels?.plutusV3),
      ];
    }
    return this.costModelsCache;
  }

  async fetchAddressUTxOs(address: string, asset?: string): Promise<UTxO[]> {
    const bytes = bytesOfHex(Address.fromBech32(address).toBytes());
    const rpcUtxos = await this.query.searchUtxosByAddress(bytes);
    const utxos = rpcUtxos.map((utxo) => this.toMeshUtxo(utxo));
    return asset ? utxos.filter((utxo) => utxo.output.amount.some((item) => item.unit === asset)) : utxos;
  }

  async fetchUTxOs(hash: string, index?: number): Promise<UTxO[]> {
    const txHash = bytesOfHex(hash);
    const rpcUtxos = await this.query.readUtxosByOutputRef([
      { txHash, outputIndex: index ?? 0 },
    ]);
    return rpcUtxos
      .filter((utxo) => index === undefined || utxo.txoRef.index === index)
      .map((utxo) => this.toMeshUtxo(utxo));
  }

  async fetchAddressAssets(address: string): Promise<Record<string, string>> {
    return utxosToAssets(await this.fetchAddressUTxOs(address));
  }

  async submitTx(tx: string): Promise<string> {
    const hash = await this.submit.submitTx(bytesOfHex(tx));
    return hexOf(hash);
  }

  async evaluateTx(tx: string): Promise<Omit<import("@meshsdk/common").Action, "data">[]> {
    const response = await this.submit.evalTx(bytesOfHex(tx));
    const cardano = response.report?.chain.case === "cardano" ? response.report.chain.value : undefined;
    if (!cardano) {
      throw new Error("UTxO RPC returned no Cardano evaluation report");
    }
    if (cardano.errors.length > 0) {
      throw new Error(`UTxO RPC evaluation failed: ${cardano.errors.map((error) => error.msg).join("; ")}`);
    }
    return cardano.redeemers.map((redeemer) => {
      const tag = REDEEMER_TAGS[redeemer.purpose];
      if (!tag) throw new Error(`UTxO RPC returned an unknown redeemer purpose: ${redeemer.purpose}`);
      return {
        tag,
        index: redeemer.index,
        budget: {
          mem: Number(redeemer.exUnits?.memory ?? 0n),
          steps: Number(redeemer.exUnits?.steps ?? 0n),
        },
      };
    });
  }

  async fetchLatestBlock(): Promise<import("@meshsdk/common").BlockInfo> {
    const tip = await this.sync.readTip();
    return {
      time: 0,
      hash: tip.hash,
      slot: String(tip.slot),
      epoch: 0,
      epochSlot: "0",
      slotLeader: "",
      size: 0,
      txCount: 0,
      output: "0",
      fees: "0",
      previousBlock: "",
      nextBlock: "",
      confirmations: 0,
      operationalCertificate: "",
      VRFKey: "",
    };
  }

  onTxConfirmed(txHash: string, callback: () => void, limit = 100): void {
    const wait = async () => {
      const updates = this.submit.waitForTx(bytesOfHex(txHash));
      for await (const stage of updates) {
        // submit.Stage.CONFIRMED is 4 in the u5c protobuf enum.
        if (stage === 4) {
          callback();
          return;
        }
      }
    };
    const timer = setTimeout(() => undefined, limit * 5_000);
    void wait().finally(() => clearTimeout(timer));
  }

  private toMeshUtxo(item: CardanoUtxo): UTxO {
    const output = item.parsedValued;
    if (!output) {
      throw new Error(
        `UTxO RPC returned output ${hexOf(item.txoRef.hash)}#${item.txoRef.index} without a parsed value`,
      );
    }
    const amount = [{ unit: "lovelace", quantity: bigIntString(output.coin) }];
    for (const multiasset of output.assets) {
      const policyId = hexOf(multiasset.policyId);
      for (const asset of multiasset.assets) {
        const legacy = (asset as unknown as { outputCoin?: RpcBig }).outputCoin;
        const quantity =
          asset.quantity.case === "outputCoin"
            ? bigIntString(asset.quantity.value)
            : bigIntString(legacy);
        amount.push({ unit: `${policyId}${hexOf(asset.name)}`, quantity });
      }
    }

    let dataHash: string | undefined;
    let plutusData: string | undefined;
    if (output.datum) {
      if (output.datum.originalCbor?.length) {
        dataHash = hexOf(output.datum.hash);
        plutusData = hexOf(output.datum.originalCbor);
      } else if (output.datum.hash?.length) {
        dataHash = hexOf(output.datum.hash);
      }
    }

    let scriptRef: string | undefined;
    let scriptHash: string | undefined;
    const script = output.script?.script;
    if (script && script.case !== "native" && script.value) {
      const language = script.case === "plutusV1" ? "V1" : script.case === "plutusV2" ? "V2" : "V3";
      scriptRef = cbor.encode(Buffer.from(hexOf(script.value), "hex")).toString("hex");
      scriptHash = deserializePlutusScript(scriptRef, language).hash();
    }

    return {
      input: {
        txHash: hexOf(item.txoRef.hash),
        outputIndex: item.txoRef.index,
      },
      output: {
        address: Address.fromBytes(HexBlob.fromBytes(output.address)).toBech32(),
        amount,
        dataHash,
        plutusData,
        scriptRef,
        scriptHash,
      },
    };
  }

  // ------------------------------------------------------------ unsupported
  // u5c is a UTxO protocol; the following have no endpoint there.

  fetchAccountInfo(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC does not expose stake account data"));
  }

  fetchAddressTxs(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC has no transaction-history endpoint"));
  }

  fetchAssetAddresses(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC has no asset-to-holder query"));
  }

  fetchAssetMetadata(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC does not expose asset metadata"));
  }

  fetchBlockInfo(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC does not expose block metadata"));
  }

  fetchCollectionAssets(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC has no policy-scoped asset query"));
  }

  fetchGovernanceProposal(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC does not expose governance proposals"));
  }

  fetchTxInfo(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC has no transaction-info endpoint"));
  }

  get(): Promise<never> {
    return Promise.reject(new Error("UTxO RPC is gRPC; there is no HTTP GET"));
  }
}
