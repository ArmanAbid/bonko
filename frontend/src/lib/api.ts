/**
 * The Bonko backend client.
 *
 * The browser never talks to a chain provider directly: the backend owns the
 * provider, the blueprint and the persisted workspace, and the wallet only ever
 * signs. Every call here is a small typed wrapper around `/api`, so a page can
 * stay about money and people rather than fetch plumbing.
 */

const BASE_KEY = "bonko.api.base";
const TOKEN_KEY = "bonko.api.token";

/** Where the backend lives. Override in Settings or with VITE_BONKO_API. */
export function apiBase(): string {
  try {
    const saved = localStorage.getItem(BASE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, "");
  } catch {
    /* storage unavailable */
  }
  const env = (import.meta.env.VITE_BONKO_API as string | undefined)?.trim();
  if (env) return env.replace(/\/+$/, "");
  // Served by serve-preview.mjs: same origin, so /api needs no host or port.
  if (/^https?:/.test(window.location.protocol) && window.location.pathname !== "/") {
    return "";
  }
  if (window.location.protocol === "http:" && window.location.port !== "") {
    return "";
  }
  return "http://127.0.0.1:8787";
}

export function setApiBase(value: string): void {
  try {
    const clean = value.trim().replace(/\/+$/, "");
    if (clean) localStorage.setItem(BASE_KEY, clean);
    else localStorage.removeItem(BASE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function setApiToken(value: string): void {
  try {
    const clean = value.trim();
    if (clean) localStorage.setItem(TOKEN_KEY, clean);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

function apiToken(): string | undefined {
  try {
    return localStorage.getItem(TOKEN_KEY)?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(apiToken() ? { authorization: `Bearer ${apiToken()}` } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    throw new ApiError(
      0,
      `Cannot reach the Bonko backend at ${apiBase()}. Start it with \`just -f backend/Justfile dev\`.`,
      error,
    );
  }

  const text = await response.text();
  let body: unknown = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const payload = body as { error?: string; details?: unknown } | null;
    throw new ApiError(
      response.status,
      payload?.error || `The backend answered ${response.status}`,
      payload?.details,
    );
  }
  return body as T;
}

// --------------------------------------------------------------- Wire types

export type AddressCheck = {
  ok: boolean;
  address?: string;
  kind?: "key" | "script" | "unknown";
  networkId?: number | null;
  keyHash?: string;
  reason?: string;
};

export type ValidationRecipient = {
  id?: string;
  name?: string;
  address: string;
  keyHash?: string;
  lovelace: string;
  ada: string;
};

export type Validation = {
  ok: boolean;
  errors: string[];
  recipients: ValidationRecipient[];
  totalLovelace: string;
  totalAda: string;
};

export type TxOutputView = {
  txHash?: string;
  outputIndex?: number;
  address: string;
  lovelace: string;
  ada: string;
  assets?: { unit: string; quantity: string }[];
  change?: boolean;
  label?: string | null;
};

export type TxSummary = {
  hash: string;
  tx: string;
  fee: string;
  feeAda: string;
  network: string;
  inputs: { txHash: string; outputIndex: number; address: string; lovelace: string }[];
  selectedInputs: { txHash: string; outputIndex: number; address: string; lovelace: string }[];
  outputs: TxOutputView[];
  change: TxOutputView[];
  signers: string[];
  warnings: { code: string; message: string }[];
  validity?: unknown;
};

export type BuildResult = TxSummary & { validation?: Validation };

export type SubmitResult = {
  hash: string;
  submittedHash: string;
  explorerUrl: string;
  transaction: TxSummary;
};

export type DeploymentView = {
  status: "pending" | "active" | "closed";
  network: string;
  networkId: 0 | 1;
  adminKeyHash: string;
  txHash: string | null;
  createdAt: string;
  updatedAt: string;
  settings: {
    address: string;
    policyId: string;
    tokenName: string;
    nftUnit: string;
    applyDelay: number;
    seed: { txHash: string; outputIndex: number };
  };
  treasury: {
    address: string;
    policyId: string;
    tokenName: string;
    nftUnit: string;
    seed: { txHash: string; outputIndex: number };
  };
  payroll: {
    scriptHash: string;
    rewardAddress: string;
    maxOutflow: string;
    maxFee: string;
  };
  walletConfig: { members: string[]; threshold: number };
};

export type TreasuryStatus = {
  deployment: DeploymentView | null;
  onChain?: {
    treasury: {
      txHash: string;
      outputIndex: number;
      address: string;
      lovelace: string;
      ada: string;
      assets: { unit: string; quantity: string }[];
      spendableLovelace: string;
    } | null;
    settings: {
      txHash: string;
      outputIndex: number;
      address: string;
      lovelace: string;
      ada: string;
    } | null;
  };
  error?: string;
};

export type TreasuryBuild = {
  deployment: DeploymentView;
  transaction: TxSummary;
  validation?: Validation;
  signers?: string[];
};

export type Health = {
  ok: boolean;
  service: string;
  version: string;
  env: { ok: true } | { ok: false; missing: string[] };
  blueprint: { ok: true; path: string } | { ok: false; error: string };
  network: string | null;
  networkId: 0 | 1 | null;
  provider: string | null;
  tip: { height: number | null; slot: number | null; time: number | null } | null;
  treasury: { status: string; address: string; txHash: string | null } | null;
};

export type Balance = {
  address: string;
  lovelace: string;
  ada: string;
  utxoCount: number;
  assets: { unit: string; quantity: string }[];
};

/** Where a submitted transaction stands, from `/api/chain/tx`. */
export type TxStatus = {
  hash: string;
  found: boolean;
  blockHeight: number | null;
  blockHash: string | null;
  confirmations: number;
  confirmed: boolean;
  tipHeight: number | null;
};

export type RecipientInput = {
  id?: string;
  name?: string;
  address: string;
  ada?: string;
  lovelace?: string;
};

export type BuildDirectInput = {
  payerAddress: string;
  recipients?: RecipientInput[];
  runId?: string;
};

// ----------------------------------------------------------------- Endpoints

export const api = {
  health: () => request<Health>("/api/health"),
  config: () => request<Record<string, unknown>>("/api/config"),
  reloadConfig: () => request<Record<string, unknown>>("/api/config/reload", { method: "POST" }),

  getState: () => request<Record<string, unknown>>("/api/state"),
  putState: (state: unknown) =>
    request<Record<string, unknown>>("/api/state", {
      method: "PUT",
      body: JSON.stringify(state),
    }),
  resetState: () => request<Record<string, unknown>>("/api/state/reset", { method: "POST" }),

  validateAddresses: (addresses: string[]) =>
    request<AddressCheck[]>("/api/validate/addresses", {
      method: "POST",
      body: JSON.stringify({ addresses }),
    }),
  validateRun: (recipients: RecipientInput[], treasuryAddress?: string) =>
    request<Validation>("/api/validate/run", {
      method: "POST",
      body: JSON.stringify({ recipients, ...(treasuryAddress ? { treasuryAddress } : {}) }),
    }),

  balance: (address: string) =>
    request<Balance>(`/api/chain/balance?address=${encodeURIComponent(address)}`),
  txStatus: (hash: string) =>
    request<TxStatus>(`/api/chain/tx?hash=${encodeURIComponent(hash)}`),
  tip: () => request<Health["tip"]>("/api/chain/tip"),

  buildDirect: (input: BuildDirectInput) =>
    request<BuildResult>("/api/tx/direct/build", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  getPendingTx: (hash: string) =>
    request<{
      hash: string;
      kind: string;
      status: "built" | "submitted";
      tx: string;
      summary: TxSummary;
      submittedHash: string | null;
    }>(`/api/tx/${hash}`),
  submitTx: (hash: string, payload: { witnessSet: string } | { signedTx: string }) =>
    request<SubmitResult>(`/api/tx/${hash}/submit`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  treasury: () => request<TreasuryStatus>("/api/treasury"),
  deployTreasury: (input: {
    payerAddress: string;
    members?: string[];
    threshold?: number;
    maxOutflowAda?: number;
    maxFeeAda?: number;
    applyDelayMs?: number;
    treasuryTokenName?: string;
  }) =>
    request<TreasuryBuild>("/api/treasury/deploy", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  fundTreasury: (input: { payerAddress: string; ada: number }) =>
    request<TreasuryBuild>("/api/treasury/fund", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  spendTreasury: (input: {
    payerAddress: string;
    recipients?: RecipientInput[];
    runId?: string;
  }) =>
    request<TreasuryBuild>("/api/treasury/spend", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  closeTreasury: (input: { payerAddress: string }) =>
    request<TreasuryBuild>("/api/treasury/close", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  discardTreasury: () =>
    request<{ deployment: null }>("/api/treasury/discard", { method: "POST" }),

  settleRun: (runId: string, input: { txHash: string; fee?: string; block?: number }) =>
    request<unknown>(`/api/runs/${encodeURIComponent(runId)}/settle`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  recordSolo: (input: {
    name?: string;
    wallet: string;
    amount: number;
    memo?: string;
    txHash: string;
    fee?: string;
    block?: number;
  }) =>
    request<unknown>("/api/payments/solo", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  topup: (address: string, ada = "1000") =>
    request<{ ok: boolean }>("/api/devnet/topup", {
      method: "POST",
      body: JSON.stringify({ address, ada }),
    }),
};

/** lovelace ("170000") → display ADA ("0.17"). */
export function adaFromLovelace(value: string | bigint | number): string {
  const n = typeof value === "bigint" ? value : BigInt(String(value || "0"));
  const whole = n / 1_000_000n;
  const fraction = (n % 1_000_000n).toString().padStart(6, "0");
  return `${whole}.${fraction}`.replace(/\.?0+$/, "") || "0";
}
