/**
 * The application service: chain operations and the persisted workspace.
 *
 * The HTTP layer only parses, authorizes and serializes. Everything that
 * touches Mesh, the blueprint, the chain or the JSON stores lives here, which
 * is also where a test can drive the flow without a socket.
 */

import { randomUUID } from "node:crypto";

import type { BuiltTx, UTxO } from "@meshsdk/core";

import {
  adaToLovelace,
  buildDirectPayout,
  buildWithPayer,
  checkAddress,
  closeTreasuryParts,
  deployTreasuryParts,
  depositTreasuryParts,
  explorerTxUrl,
  networkIdOf,
  SETTINGS_TOKEN_NAME,
  spendTreasuryParts,
  TREASURY_TOKEN_NAME,
  validateRun,
  type Network,
  type RecipientInput,
} from "bonko-off-chain";

import type { ServerConfig } from "./config.js";
import { ChainService } from "./chain.js";
import {
  DeploymentStore,
  deploymentView,
  previewDeployment,
  scriptsFor,
  type DeploymentRecord,
} from "./deployment.js";
import { badRequest, conflict, HttpError, notFound } from "./errors.js";
import { PendingStore, type PendingKind } from "./pending.js";
import { bodyHash, explorerUrl, mergeWitnessSet, txSummary, validationView } from "./serialize.js";
import { JsonStore } from "./store.js";
import {
  emptyState,
  isState,
  normalizeState,
  recipientsFromRun,
  runTotal,
  type State,
} from "./types.js";

export type AppDeps = {
  config: ServerConfig;
  chain: ChainService;
  state: JsonStore<State>;
  deployments: DeploymentStore;
  pending: PendingStore;
};

/**
 * A settings proposal is a signer-threshold change, so the timelock is the
 * admin's only brake. One hour is the floor; a day is the default, long enough
 * for members to notice a proposal before it takes effect.
 */
export const MIN_APPLY_DELAY_MS = 60 * 60 * 1000;
export const DEFAULT_APPLY_DELAY_MS = 24 * 60 * 60 * 1000;

export function createDeps(config: ServerConfig): AppDeps {
  return {
    config,
    chain: new ChainService(),
    state: new JsonStore<State>(config.statePath, () => emptyState(), isState),
    deployments: new DeploymentStore(config.deploymentPath),
    pending: new PendingStore(config.pendingDir),
  };
}

// --------------------------------------------------------------- Body helpers

type Body = Record<string, unknown>;

function asBody(value: unknown): Body {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw badRequest("Expected a JSON object body");
  }
  return value as Body;
}

function requireString(body: Body, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest(`"${key}" is required`);
  }
  return value.trim();
}

function optionalString(body: Body, key: string): string | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw badRequest(`"${key}" must be a string`);
  return value.trim();
}

function optionalNumber(body: Body, key: string, fallback: number): number {
  const value = body[key];
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw badRequest(`"${key}" must be a number`);
  return parsed;
}

function optionalBoolean(body: Body, key: string): boolean {
  const value = body[key];
  if (typeof value === "boolean") return value;
  return value === "true";
}

function recipientsBody(value: unknown): RecipientInput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest('"recipients" must be a non-empty array');
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw badRequest(`recipient ${index} must be an object`);
    }
    const entry = item as Body;
    const address = requireString(entry, "address");
    const ada =
      entry.ada === undefined || entry.ada === null ? undefined : String(entry.ada);
    const lovelace =
      entry.lovelace === undefined || entry.lovelace === null
        ? undefined
        : String(entry.lovelace);
    if (!ada && !lovelace) {
      throw badRequest(`recipient ${index} needs "ada" or "lovelace"`);
    }
    return {
      ...(typeof entry.id === "string" ? { id: entry.id } : {}),
      ...(typeof entry.name === "string" ? { name: entry.name } : {}),
      address,
      ...(ada ? { ada } : {}),
      ...(lovelace ? { lovelace } : {}),
    };
  });
}

function hexTokenName(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length === 0 || bytes.length > 32) {
    throw badRequest("The treasury token name must be 1–32 UTF-8 bytes");
  }
  return bytes.toString("hex");
}

function parseMembers(value: unknown, fallback: string): string[] {
  if (value === undefined || value === null) return [fallback];
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest('"members" must be a non-empty array of key hashes');
  }
  const members = value.map((member) => {
    if (typeof member !== "string" || !/^[0-9a-fA-F]{56}$/.test(member.trim())) {
      throw badRequest("Every treasury member must be a 56-character key hash");
    }
    return member.trim().toLowerCase();
  });
  const unique = [...new Set(members)];
  if (unique.length !== members.length) {
    throw badRequest("Treasury members must be unique");
  }
  return unique;
}

function asNetworkId(value: Network): 0 | 1 {
  return networkIdOf(value);
}

// --------------------------------------------------------------- Service

export class BonkoService {
  constructor(readonly deps: AppDeps) {}

  get chain(): ChainService {
    return this.deps.chain;
  }

  get config(): ServerConfig {
    return this.deps.config;
  }

  get network(): Network {
    return this.chain.requireEnv().network;
  }

  get networkId(): 0 | 1 {
    return this.chain.networkId;
  }

  // ------------------------------------------------------------- status

  async health() {
    const status = this.chain.status();
    const tip = await withTimeout(this.chain.tip(), 4_000).catch(() => null);
    const deployment = await this.deps.deployments.read().catch(() => null);
    return {
      ok: true,
      service: "bonko-backend",
      version: "0.1.0",
      now: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      ...status,
      tip,
      treasury: deployment
        ? {
            status: deployment.status,
            address: deployment.treasury.address,
            txHash: deployment.txHash ?? null,
          }
        : null,
    };
  }

  async configView() {
    const status = this.chain.status();
    return {
      service: "bonko-backend",
      version: "0.1.0",
      ...status,
      explorerBase: this.chain.network ? explorerUrl(this.chain.network, "") : null,
      assets: ["lovelace"],
      treasury: deploymentView(await this.deps.deployments.read()),
      limits: {
        maxBodyBytes: this.config.bodyLimitBytes,
        treasuryMinContinuationLovelace: ChainService.MIN_TREASURY_LOVELACE.toString(),
      },
    };
  }

  // ------------------------------------------------------------- state

  async readState(): Promise<State> {
    // Files written before sessions were browser-only may still carry one. Never
    // hand it out: every reader gets the shared workspace with no login attached.
    return { ...normalizeState(await this.deps.state.read()), session: null };
  }

  async replaceState(value: unknown): Promise<State> {
    if (!isState(value)) {
      throw badRequest("The body is not a Bonko workspace state");
    }
    // The workspace file is shared; a sign-in is not. Drop any session a client
    // sends so one browser can never hand its login to another.
    const state = { ...normalizeState(value), session: null };
    await this.deps.state.write(state);
    return state;
  }

  async resetState(): Promise<State> {
    const state = emptyState();
    await this.deps.state.write(state);
    return state;
  }

  /** Mark a run settled with the transaction that paid it. */
  async settleRun(runId: string, rawBody: unknown) {
    const body = asBody(rawBody);
    const txHash = requireString(body, "txHash").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txHash)) {
      throw badRequest("txHash must be a 64-character transaction hash");
    }
    const fee = optionalString(body, "fee") ?? "0.17";
    const block = optionalNumber(body, "block", 0);
    const at = optionalString(body, "at") ?? new Date().toISOString();

    const state = await this.deps.state.update((current) => {
      const run = current.runs.find((candidate) => candidate.id === runId);
      if (!run) throw notFound(`Run "${runId}" does not exist`);
      if (run.status === "settled") return current;
      const total = runTotal(run);
      return {
        ...current,
        wallet: {
          ...current.wallet,
          balance: Math.max(0, round2(current.wallet.balance - total)),
        },
        runs: current.runs.map((candidate) =>
          candidate.id === runId
            ? {
                ...candidate,
                status: "settled" as const,
                tx: { hash: txHash, block, fee, at },
              }
            : candidate,
        ),
      };
    });
    return state.runs.find((run) => run.id === runId) ?? null;
  }

  /** Record a one-off payment built outside a run (QuickPay). */
  async recordSolo(rawBody: unknown) {
    const body = asBody(rawBody);
    const wallet = this.chain.assertAddress(requireString(body, "wallet"));
    const amount = optionalNumber(body, "amount", 0);
    if (!(amount > 0)) throw badRequest("amount must be greater than zero");
    const name = optionalString(body, "name") ?? "One-off payment";
    const memo = optionalString(body, "memo") ?? "";
    const txHash = requireString(body, "txHash").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txHash)) {
      throw badRequest("txHash must be a 64-character transaction hash");
    }
    const fee = optionalString(body, "fee") ?? "0.17";
    const block = optionalNumber(body, "block", 0);
    const at = optionalString(body, "at") ?? new Date().toISOString();

    const state = await this.deps.state.update((current) => ({
      ...current,
      wallet: {
        ...current.wallet,
        balance: Math.max(0, round2(current.wallet.balance - amount)),
      },
      solo: [
        {
          id: `sp-${randomUUID().slice(0, 8)}`,
          name,
          wallet,
          amount,
          memo,
          at: at.slice(0, 10),
          tx: { hash: txHash, block, fee, at },
        },
        ...current.solo,
      ],
    }));
    return state.solo[0] ?? null;
  }

  // ------------------------------------------------------------- validation

  validateAddresses(rawBody: unknown) {
    const body = asBody(rawBody);
    const addresses = body.addresses;
    if (!Array.isArray(addresses)) throw badRequest('"addresses" must be an array');
    return addresses.map((address) => {
      if (typeof address !== "string") {
        throw badRequest("Every address must be a string");
      }
      return checkAddress(address, this.networkId);
    });
  }

  validateRun(rawBody: unknown): ReturnType<typeof validationView> {
    const body = asBody(rawBody);
    const recipients = recipientsBody(body.recipients);
    const treasuryAddress = optionalString(body, "treasuryAddress");
    const result = validateRun(recipients, {
      networkId: this.networkId,
      ...(treasuryAddress ? { treasuryAddress } : {}),
    });
    return validationView(result);
  }

  // ------------------------------------------------------------- direct payouts

  /** Resolve recipients from a run id, an explicit list, or both. */
  async resolveRecipients(body: Body): Promise<RecipientInput[]> {
    if (Array.isArray(body.recipients) && body.recipients.length > 0) {
      return recipientsBody(body.recipients);
    }
    const runId = optionalString(body, "runId");
    if (!runId) throw badRequest('Provide "recipients" or "runId"');
    const state = await this.readState();
    return recipientsFromRun(state, runId);
  }

  async buildDirect(rawBody: unknown) {
    const body = asBody(rawBody);
    const payerAddress = this.chain.assertAddress(requireString(body, "payerAddress"));
    const recipients = await this.resolveRecipients(body);

    const deployment = await this.deps.deployments.read();
    const treasuryAddress =
      deployment && deployment.status === "active" ? deployment.treasury.address : undefined;

    const validation = validateRun(recipients, {
      networkId: this.networkId,
      ...(treasuryAddress ? { treasuryAddress } : {}),
    });
    if (!validation.ok) {
      throw new HttpError(400, "The payment run has validation errors", validationView(validation));
    }

    const builder = await this.chain.builder();
    const built = await buildDirectPayout(builder, {
      payerAddress,
      outputs: validation.recipients.map((recipient) => ({
        address: recipient.address,
        lovelace: recipient.lovelace,
        ...(recipient.name ? { label: recipient.name } : {}),
      })),
    });

    const summary = txSummary(built);
    await this.savePending(built, "direct", summary, this.network);
    return { ...summary, validation: validationView(validation) };
  }

  // ------------------------------------------------------------- treasury

  async treasuryStatus() {
    const record = await this.deps.deployments.read();
    if (!record) return { deployment: null };
    const view = deploymentView(record);
    if (record.status !== "active") return { deployment: view };

    try {
      const [treasuryUtxos, settingsUtxos] = await Promise.all([
        this.chain.utxosWithUnit(record.treasury.address, record.treasury.nftUnit),
        this.chain.utxosWithUnit(record.settings.address, record.settings.nftUnit),
      ]);
      const treasuryUtxo = treasuryUtxos[0];
      return {
        deployment: view,
        onChain: {
          treasury: treasuryUtxo
            ? {
                txHash: treasuryUtxo.input.txHash,
                outputIndex: treasuryUtxo.input.outputIndex,
                address: treasuryUtxo.output.address,
                lovelace: lovelaceOfUtxo(treasuryUtxo).toString(),
                ada: lovelaceAda(treasuryUtxo),
                assets: treasuryUtxo.output.amount,
                spendableLovelace: this.chain
                  .spendableLovelace(treasuryUtxo.output.amount)
                  .toString(),
              }
            : null,
          settings: settingsUtxos[0]
            ? {
                txHash: settingsUtxos[0].input.txHash,
                outputIndex: settingsUtxos[0].input.outputIndex,
                address: settingsUtxos[0].output.address,
                lovelace: lovelaceOfUtxo(settingsUtxos[0]).toString(),
                ada: lovelaceAda(settingsUtxos[0]),
              }
            : null,
        },
      };
    } catch (error) {
      return {
        deployment: view,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async deployTreasury(rawBody: unknown) {
    const body = asBody(rawBody);
    const payerAddress = this.chain.assertAddress(requireString(body, "payerAddress"));
    const adminKeyHash = this.chain.keyHashOf(payerAddress);
    if (!adminKeyHash) {
      throw badRequest("The payer must be a key-controlled wallet address");
    }

    const existing = await this.deps.deployments.read();
    if (existing && (existing.status === "pending" || existing.status === "active")) {
      if (!optionalBoolean(body, "force")) {
        throw conflict(
          existing.status === "pending"
            ? "A treasury deployment is already waiting for signatures"
            : "A treasury is already active; close it before deploying another",
          deploymentView(existing),
        );
      }
      if (existing.status === "active") {
        throw conflict(
          "Close the active treasury before deploying a new one",
          deploymentView(existing),
        );
      }
    }

    const { validators } = this.chain.requireBlueprint();
    const network = this.network;
    const networkId = asNetworkId(network);

    const members = parseMembers(body.members, adminKeyHash);
    if (!members.includes(adminKeyHash)) {
      throw badRequest(
        "The connected wallet must be one of the treasury members (it is the admin and a signer)",
      );
    }
    const threshold = Math.trunc(
      optionalNumber(body, "threshold", members.length === 1 ? 1 : 2),
    );
    if (threshold < 1 || threshold > members.length) {
      throw badRequest(`threshold must be between 1 and ${members.length}`);
    }

    const maxOutflowAda = optionalNumber(body, "maxOutflowAda", 50_000);
    const maxFeeAda = optionalNumber(body, "maxFeeAda", 2);
    if (!(maxOutflowAda > 0)) throw badRequest("maxOutflowAda must be greater than zero");
    if (!(maxFeeAda > 0)) throw badRequest("maxFeeAda must be greater than zero");

    const seeds = await this.selectSeeds(payerAddress);
    // Settings changes are admin-authorized. The timelock is what gives the
    // other members a chance to see a threshold change before it applies.
    const applyDelay = Math.trunc(
      optionalNumber(body, "applyDelayMs", DEFAULT_APPLY_DELAY_MS),
    );
    if (applyDelay < MIN_APPLY_DELAY_MS) {
      throw badRequest(
        `applyDelayMs must be at least one hour (${MIN_APPLY_DELAY_MS} ms)`,
      );
    }
    const input = {
      network,
      networkId,
      adminKeyHash,
      settingsSeed: toTxInput(seeds.settingsSeed),
      treasurySeed: toTxInput(seeds.treasurySeed),
      applyDelay,
      settingsTokenName: SETTINGS_TOKEN_NAME,
      treasuryTokenName: hexTokenName(
        optionalString(body, "treasuryTokenName"),
        TREASURY_TOKEN_NAME,
      ),
      maxOutflow: adaToLovelace(String(maxOutflowAda)),
      maxFee: adaToLovelace(String(maxFeeAda)),
      walletConfig: { members, threshold },
    };

    const { record, scripts } = previewDeployment(input, validators);

    const parts = deployTreasuryParts({
      settingsScript: scripts.settings.script,
      settingsSeed: seeds.settingsSeed,
      settingsDatum: scripts.settingsDatum,
      treasuryScript: scripts.treasury.script,
      treasurySeed: seeds.treasurySeed,
      payrollPolicyScript: scripts.payroll,
      admin: scripts.admin,
      walletTokenName: record.treasury.tokenName,
      networkId,
    });

    const builder = await this.chain.builder();
    const built = await buildWithPayer(builder, parts, payerAddress);

    record.txHash = built.txHash;
    record.updatedAt = new Date().toISOString();
    await this.deps.deployments.write(record);

    const summary = txSummary(built);
    await this.savePending(built, "treasury-deploy", summary, network);
    return {
      deployment: deploymentView(record),
      transaction: summary,
    };
  }

  async fundTreasury(rawBody: unknown) {
    const body = asBody(rawBody);
    const payerAddress = this.chain.assertAddress(requireString(body, "payerAddress"));
    const amountAda = optionalNumber(body, "ada", 0);
    if (!(amountAda > 0)) throw badRequest('"ada" must be greater than zero');
    const amount = adaToLovelace(String(amountAda));

    const { record, scripts } = await this.activeTreasury();
    const treasuryUtxo = await this.requireTreasuryUtxo(record);

    const parts = depositTreasuryParts({
      treasuryScript: scripts.treasury.script,
      treasuryUtxo,
      payrollPolicyScript: scripts.payroll,
      lovelace: amount,
    });

    const builder = await this.chain.builder();
    const built = await buildWithPayer(builder, parts, payerAddress);
    const summary = txSummary(built);
    await this.savePending(built, "treasury-fund", summary, record.network);
    return { deployment: deploymentView(record), transaction: summary };
  }

  async spendTreasury(rawBody: unknown) {
    const body = asBody(rawBody);
    const payerAddress = this.chain.assertAddress(requireString(body, "payerAddress"));
    const { record, scripts } = await this.activeTreasury();
    const treasuryUtxo = await this.requireTreasuryUtxo(record);
    const settingsUtxo = await this.requireSettingsUtxo(record);

    const recipients = await this.resolveRecipients(body);
    const validation = validateRun(recipients, {
      networkId: record.networkId,
      treasuryAddress: record.treasury.address,
    });
    if (!validation.ok) {
      throw new HttpError(400, "The payment run has validation errors", validationView(validation));
    }

    const available = this.chain.spendableLovelace(treasuryUtxo.output.amount);
    if (validation.totalLovelace > available) {
      throw badRequest(
        `The treasury can release at most ${available} lovelace while keeping its NFT output above the minimum`,
        {
          treasuryLovelace: lovelaceOfUtxo(treasuryUtxo).toString(),
          maxOutflowLovelace: record.payroll.maxOutflow,
          requestedLovelace: validation.totalLovelace.toString(),
        },
      );
    }

    const payerKey = this.chain.keyHashOf(payerAddress);
    if (!payerKey) throw badRequest("The payer must be a key-controlled wallet address");
    if (!record.walletConfig.members.includes(payerKey)) {
      throw badRequest("The connected wallet is not a member of this treasury");
    }
    const signers = selectSigners(
      record.walletConfig.members,
      record.walletConfig.threshold,
      payerKey,
    );

    const parts = spendTreasuryParts({
      treasuryScript: scripts.treasury.script,
      treasuryUtxo,
      settingsUtxo,
      payrollPolicyScript: scripts.payroll,
      payouts: validation.recipients.map((recipient) => ({
        address: recipient.address,
        lovelace: recipient.lovelace,
      })),
      signers,
    });

    const builder = await this.chain.builder();
    const built = await buildWithPayer(builder, parts, payerAddress);
    const summary = txSummary(built);
    await this.savePending(built, "treasury-spend", summary, record.network);
    return {
      deployment: deploymentView(record),
      transaction: summary,
      validation: validationView(validation),
      signers,
    };
  }

  async closeTreasury(rawBody: unknown) {
    const body = asBody(rawBody);
    const payerAddress = this.chain.assertAddress(requireString(body, "payerAddress"));
    const { record, scripts } = await this.activeTreasury();
    const treasuryUtxo = await this.requireTreasuryUtxo(record);

    const payerKey = this.chain.keyHashOf(payerAddress);
    if (payerKey !== record.adminKeyHash) {
      throw badRequest("Only the treasury admin key can close it");
    }

    const parts = closeTreasuryParts({
      treasuryScript: scripts.treasury.script,
      treasuryUtxo,
      payrollPolicyScript: scripts.payroll,
      admin: scripts.admin,
      walletTokenName: record.treasury.tokenName,
    });

    const builder = await this.chain.builder();
    const built = await buildWithPayer(builder, parts, payerAddress);
    const summary = txSummary(built);
    await this.savePending(built, "treasury-close", summary, record.network);
    return { deployment: deploymentView(record), transaction: summary };
  }

  /** Forget a pending deployment whose transaction was never signed. */
  async discardTreasury() {
    const existing = await this.deps.deployments.read();
    if (!existing) throw notFound("There is no treasury deployment to discard");
    if (existing.status === "active") {
      throw conflict("Close the active treasury before discarding it", deploymentView(existing));
    }
    await this.deps.deployments.clear();
    return { deployment: null };
  }

  // ------------------------------------------------------------- submit

  async submit(rawHash: string, rawBody: unknown) {
    const body = asBody(rawBody);
    const signedInput = optionalString(body, "signedTx");
    const witnessSet = optionalString(body, "witnessSet");
    if (!signedInput && !witnessSet) {
      throw badRequest('Provide "signedTx" or "witnessSet"');
    }

    const pending = await this.deps.pending.get(rawHash);
    const fullTx = witnessSet
      ? mergeWitnessSet(pending.cbor, witnessSet)
      : (signedInput as string);
    const hash = bodyHash(fullTx);
    if (hash !== pending.hash.toLowerCase()) {
      throw badRequest(
        "The signed transaction does not match the built transaction (body hash differs)",
        { expected: pending.hash, received: hash },
      );
    }

    let submittedHash: string;
    try {
      const provider = this.chain.provider();
      if (!provider.submitTx) {
        throw new HttpError(
          501,
          "The configured provider cannot submit transactions; use a wallet to submit the signed CBOR",
        );
      }
      submittedHash = await provider.submitTx(fullTx);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(
        502,
        `Submission failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    submittedHash = (submittedHash || hash).toLowerCase();

    await this.deps.pending.markSubmitted(pending.hash, submittedHash);
    await this.applySubmitted(pending.kind, pending.hash, submittedHash);

    return {
      hash: pending.hash,
      submittedHash,
      explorerUrl: explorerTxUrl(this.network, submittedHash),
      transaction: pending.summary,
    };
  }

  async pendingTx(hash: string) {
    const pending = await this.deps.pending.get(hash);
    return {
      hash: pending.hash,
      kind: pending.kind,
      status: pending.status,
      createdAt: pending.createdAt,
      network: pending.network,
      tx: pending.cbor,
      summary: pending.summary,
      submittedHash: pending.submittedHash ?? null,
      submittedAt: pending.submittedAt ?? null,
    };
  }

  // ------------------------------------------------------------- internals

  private async savePending(
    built: BuiltTx,
    kind: PendingKind,
    summary: unknown,
    network: Network,
  ) {
    await this.deps.pending.save({
      hash: built.txHash,
      kind,
      cbor: built.tx,
      createdAt: new Date().toISOString(),
      network,
      summary,
      status: "built",
    });
  }

  private async applySubmitted(kind: PendingKind, hash: string, submittedHash: string) {
    if (kind !== "treasury-deploy" && kind !== "treasury-close") return;
    await this.deps.deployments.update((current) => {
      if (!current || current.txHash?.toLowerCase() !== hash.toLowerCase()) return current;
      return {
        ...current,
        status: kind === "treasury-close" ? "closed" : "active",
        txHash: submittedHash,
        updatedAt: new Date().toISOString(),
      };
    });
  }

  private async activeTreasury(): Promise<{
    record: DeploymentRecord;
    scripts: ReturnType<typeof scriptsFor>;
  }> {
    const record = await this.deps.deployments.read();
    if (!record) throw badRequest("Deploy a treasury before using it");
    if (record.status === "pending") {
      throw conflict(
        "The treasury deploy transaction has not been submitted yet",
        deploymentView(record),
      );
    }
    if (record.status === "closed") {
      throw conflict("The treasury is closed", deploymentView(record));
    }
    if (record.networkId !== this.networkId) {
      throw conflict(
        `The treasury was deployed on ${record.network}, but the backend is configured for ${this.network}`,
        { treasuryNetwork: record.network, backendNetwork: this.network },
      );
    }
    const { validators } = this.chain.requireBlueprint();
    return { record, scripts: scriptsFor(record, validators) };
  }

  private async requireTreasuryUtxo(record: DeploymentRecord): Promise<UTxO> {
    const utxos = await this.chain.utxosWithUnit(
      record.treasury.address,
      record.treasury.nftUnit,
    );
    const utxo = utxos[0];
    if (!utxo) {
      throw conflict(
        "No treasury UTxO with its NFT was found. If the deploy transaction was just submitted, wait for it to confirm.",
        { address: record.treasury.address, nftUnit: record.treasury.nftUnit },
      );
    }
    return utxo;
  }

  private async requireSettingsUtxo(record: DeploymentRecord): Promise<UTxO> {
    const utxos = await this.chain.utxosWithUnit(
      record.settings.address,
      record.settings.nftUnit,
    );
    const utxo = utxos[0];
    if (!utxo) {
      throw conflict("No settings UTxO with its NFT was found", {
        address: record.settings.address,
        nftUnit: record.settings.nftUnit,
      });
    }
    return utxo;
  }

  /**
   * Pick two small UTxOs for the one-shot seeds and leave at least one larger
   * UTxO for fees and collateral. Seeds are spent by the deploy transaction;
   * using the smallest keeps the wallet's spendable balance together.
   */
  private async selectSeeds(payerAddress: string): Promise<{
    settingsSeed: UTxO;
    treasurySeed: UTxO;
  }> {
    const utxos = await this.chain.utxosAt(payerAddress);
    const sorted = [...utxos].sort(compareLovelace);
    const usable = sorted.filter((utxo) => lovelaceOfUtxo(utxo) >= 1_000_000n);
    if (usable.length < 3) {
      throw badRequest(
        "The wallet needs at least three UTxOs: two one-shot seeds for settings and treasury, and one for fees and collateral. Deposit more ADA or split an existing UTxO.",
        { utxoCount: utxos.length, usableCount: usable.length },
      );
    }
    const [settingsSeed, treasurySeed] = usable;
    const collateral = usable
      .slice(2)
      .find((utxo) => lovelaceOfUtxo(utxo) >= 2_000_000n);
    if (!collateral) {
      throw badRequest(
        "The wallet needs a spare UTxO with at least 2 ADA for collateral. Deposit more ADA.",
        { utxoCount: utxos.length },
      );
    }
    return { settingsSeed, treasurySeed };
  }
}

// --------------------------------------------------------------- Utilities

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function lovelaceOfUtxo(utxo: UTxO): bigint {
  const lovelace = utxo.output.amount.find((asset) => asset.unit === "lovelace");
  return lovelace ? BigInt(lovelace.quantity) : 0n;
}

function compareLovelace(a: UTxO, b: UTxO): number {
  const left = lovelaceOfUtxo(a);
  const right = lovelaceOfUtxo(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

function toTxInput(utxo: UTxO) {
  return { txHash: utxo.input.txHash, outputIndex: utxo.input.outputIndex };
}

function lovelaceAda(utxo: UTxO): string {
  const lovelace = lovelaceOfUtxo(utxo);
  const whole = lovelace / 1_000_000n;
  const fraction = (lovelace % 1_000_000n).toString().padStart(6, "0");
  return `${whole}.${fraction}`;
}

/** Put the connected wallet first, then fill the quorum from the member list. */
function selectSigners(members: string[], threshold: number, payer: string): string[] {
  const ordered = [payer, ...members.filter((member) => member !== payer)];
  return ordered.slice(0, Math.max(1, threshold));
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Timed out")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
