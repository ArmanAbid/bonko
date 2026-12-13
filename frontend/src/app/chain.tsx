/**
 * The chain session: which wallet is connected, what it holds, whether a
 * treasury is deployed, and how a payment becomes a signed transaction.
 *
 * This is deliberately separate from the workspace store. The store is the
 * company's books (people, runs, schedules); this is the Cardano side. Pages
 * compose the two: the store says *who* is paid, this module says *how*.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  api,
  adaFromLovelace,
  ApiError,
  apiBase,
  type BuildResult,
  type Health,
  type RecipientInput,
  type SubmitResult,
  type TreasuryBuild,
  type TreasuryStatus,
  type TxSummary,
} from "../lib/api";
import {
  browserWallets,
  enableWallet,
  lovelaceFromValue,
  networkName,
  signDataProof,
  signTx as signWithWallet,
  walletAddresses,
  walletAddressList,
  walletNetworkId,
  type Cip30Api,
  type InjectedWallet,
} from "../lib/wallet";
import type { SignatureProof } from "./store";

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

export type WalletSession = {
  id: string;
  name: string;
  address: string;
  /** The address exactly as CIP-30 returned it; `signData` takes this form. */
  rawAddress: string;
  networkId: 0 | 1;
  lovelace: string;
};

export type ApprovalRequest = {
  runId: string;
  runName: string;
  totalAda: string;
  signerId: string;
  signerName: string;
};

export type PaymentSource = "agent" | "treasury";

export type PaymentBuild = {
  source: PaymentSource;
  hash: string;
  transaction: TxSummary;
};

export type PaymentRecipient = RecipientInput & { ada: string };

type ChainApi = {
  /** The backend answered at least once. */
  online: boolean;
  health: Health | null;
  error: string | null;
  apiBase: string;
  wallets: InjectedWallet[];
  status: ConnectionStatus;
  wallet: WalletSession | null;
  balanceAda: string | null;
  /** Why the chain balance could not be read, if it could not. */
  balanceError: string | null;
  balanceChecking: boolean;
  /** Where the number came from: the wallet itself, or the chain. */
  balanceSource: "wallet" | "chain" | null;
  networkMismatch: boolean;
  treasury: TreasuryStatus | null;
  treasuryBusy: boolean;
  connect: (id?: string) => Promise<WalletSession>;
  disconnect: () => void;
  refresh: () => Promise<void>;
  /** Re-read the connected wallet's ADA, from the wallet and then the chain. */
  refreshBalance: () => Promise<void>;
  refreshTreasury: () => Promise<TreasuryStatus | null>;
  buildPayment: (
    recipients: PaymentRecipient[],
    options?: { source?: PaymentSource; runId?: string },
  ) => Promise<PaymentBuild>;
  submitPayment: (build: PaymentBuild) => Promise<SubmitResult>;
  /** Confirm a run approval with the connected wallet's own signature popup. */
  approveRun: (input: ApprovalRequest) => Promise<SignatureProof>;
  treasuryDeploy: (input?: {
    maxOutflowAda?: number;
    maxFeeAda?: number;
    threshold?: number;
    members?: string[];
  }) => Promise<PaymentBuild>;
  treasuryFund: (ada: number) => Promise<PaymentBuild>;
  treasuryClose: () => Promise<PaymentBuild>;
  treasuryDiscard: () => Promise<void>;
  topup: (ada?: string) => Promise<void>;
};

const Ctx = createContext<ChainApi | null>(null);

const WALLET_KEY = "bonko.wallet.id";

function savedWallet(): string | undefined {
  try {
    return localStorage.getItem(WALLET_KEY)?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function rememberWallet(id: string | undefined): void {
  try {
    if (id) localStorage.setItem(WALLET_KEY, id);
    else localStorage.removeItem(WALLET_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function ChainProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [treasury, setTreasury] = useState<TreasuryStatus | null>(null);
  const [treasuryBusy, setTreasuryBusy] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [balanceChecking, setBalanceChecking] = useState(false);
  const [balanceSource, setBalanceSource] = useState<"wallet" | "chain" | null>(null);
  const apiRef = useRef<Cip30Api | null>(null);
  // Read inside callbacks that must not re-create when health arrives.
  const healthRef = useRef<Health | null>(null);

  const [wallets, setWallets] = useState<InjectedWallet[]>([]);

  useEffect(() => {
    healthRef.current = health;
  }, [health]);

  useEffect(() => {
    setWallets(browserWallets());
  }, []);

  const rememberBalance = useCallback((address: string, lovelace: string) => {
    setWallet((current) =>
      current && current.address === address ? { ...current, lovelace } : current,
    );
  }, []);

  /**
   * The connected wallet's ADA.
   *
   * Order matters. `getBalance()` is the wallet's own total across every
   * address it controls, so it is both the fastest and the only complete
   * answer; reading one address from the chain misses funds on other derived
   * addresses. The chain fallback sums every address the wallet reveals, and
   * if both fail the UI is told why instead of being shown a silent zero.
   */
  const refreshWalletBalance = useCallback(
    async (session: WalletSession): Promise<string> => {
      const cip30 = apiRef.current;
      setBalanceChecking(true);
      setBalanceError(null);

      const backend = healthRef.current;
      if (backend?.networkId != null && session.networkId !== backend.networkId) {
        const mine = session.networkId === 1 ? "Mainnet" : "a testnet";
        const theirs =
          backend.network === "mainnet"
            ? "Mainnet"
            : backend.network === "preprod"
              ? "Preprod"
              : backend.network === "preview"
                ? "Preview"
                : "another network";
        setBalanceSource(null);
        setBalanceChecking(false);
        setBalanceError(
          `Your wallet is on ${mine}, but Bonko is on ${theirs}. ADA on ${mine} cannot be read or spent here — switch the network in your wallet, then refresh.`,
        );
        return session.lovelace;
      }

      const failures: string[] = [];
      const describe = (failure: unknown) =>
        failure instanceof ApiError
          ? failure.message
          : failure instanceof Error
            ? failure.message
            : String(failure);

      // 1. Ask the wallet. It knows its total, including addresses Bonko never sees.
      if (cip30) {
        try {
          const lovelace = lovelaceFromValue(await cip30.getBalance()).toString();
          rememberBalance(session.address, lovelace);
          setBalanceSource("wallet");
          setBalanceChecking(false);
          return lovelace;
        } catch (failure) {
          failures.push(describe(failure));
        }
      }

      // 2. Sum every address the wallet reveals, through the backend.
      try {
        const revealed = cip30 ? await walletAddressList(cip30) : [];
        const addresses = [...new Set([session.address, ...revealed])];
        const summaries = await Promise.all(addresses.map((address) => api.balance(address)));
        const total = summaries.reduce((sum, item) => sum + BigInt(item.lovelace || "0"), 0n);
        const lovelace = total.toString();
        rememberBalance(session.address, lovelace);
        setBalanceSource("chain");
        setBalanceChecking(false);
        return lovelace;
      } catch (failure) {
        failures.push(describe(failure));
      }

      setBalanceSource(null);
      setBalanceChecking(false);
      setBalanceError(
        `Could not read this wallet's balance. ${failures.filter(Boolean).slice(-1)[0] ?? "The wallet did not answer."}`,
      );
      return session.lovelace;
    },
    [rememberBalance],
  );

  const refresh = useCallback(async () => {
    try {
      const next = await api.health();
      healthRef.current = next;
      setHealth(next);
      setError(null);
    } catch (failure) {
      healthRef.current = null;
      setHealth(null);
      setError(failure instanceof ApiError ? failure.message : String(failure));
    }
    try {
      const next = await api.treasury();
      setTreasury(next);
    } catch {
      /* treasury is optional; health already reports the backend */
    }
  }, []);

  const refreshTreasury = useCallback(async () => {
    try {
      const next = await api.treasury();
      setTreasury(next);
      return next;
    } catch (failure) {
      setTreasury(null);
      if (failure instanceof ApiError && failure.status !== 0) {
        setError(failure.message);
      }
      return null;
    }
  }, []);

  const connect = useCallback(
    async (id?: string) => {
      const choices = browserWallets();
      setWallets(choices);
      if (choices.length === 0) {
        throw new Error(
          "No CIP-30 wallet detected. Install Eternl, Lace, Nami or Typhon, then reload this page.",
        );
      }
      const target = id ?? savedWallet() ?? choices[0]!.id;
      setStatus("connecting");
      setError(null);
      try {
        const { wallet: injected, api: cip30 } = await enableWallet(target);
        const { address, rawAddress } = await walletAddresses(cip30);
        const networkId = await walletNetworkId(cip30);
        apiRef.current = cip30;

        const session: WalletSession = {
          id: injected.id,
          name: injected.name,
          address,
          rawAddress,
          networkId,
          lovelace: "0",
        };
        setWallet(session);
        setStatus("connected");
        rememberWallet(injected.id);

        // The health check is what tells the UI the backend's network, so read
        // it before deciding whether the wallet matches.
        if (!health) {
          try {
            const next = await api.health();
            healthRef.current = next;
            setHealth(next);
          } catch {
            /* offline is fine: the wallet stays connected */
          }
        }
        const lovelace = await refreshWalletBalance(session);
        return { ...session, lovelace };
      } catch (failure) {
        setStatus("disconnected");
        const message = failure instanceof Error ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      }
    },
    [health, refreshWalletBalance],
  );

  const disconnect = useCallback(() => {
    apiRef.current = null;
    setWallet(null);
    setStatus("disconnected");
    setBalanceError(null);
    setBalanceSource(null);
    setBalanceChecking(false);
    rememberWallet(undefined);
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!wallet) return;
    await refreshWalletBalance(wallet);
  }, [wallet, refreshWalletBalance]);

  // Reconnect after a reload when the wallet has already authorised us. Wallets
  // that require a gesture reject this, and the user just connects again.
  useEffect(() => {
    const id = savedWallet();
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const { wallet: injected, api: cip30 } = await enableWallet(id);
        if (cancelled) return;
        const { address, rawAddress } = await walletAddresses(cip30);
        const networkId = await walletNetworkId(cip30);
        apiRef.current = cip30;
        setWallet({
          id: injected.id,
          name: injected.name,
          address,
          rawAddress,
          networkId,
          lovelace: "0",
        });
        setStatus("connected");
      } catch {
        /* a gesture is needed; leave the user to connect manually */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Refresh the balance when a connected wallet appears or after a payment.
  useEffect(() => {
    if (!wallet) return;
    void refreshWalletBalance(wallet);
  }, [wallet?.address, refreshWalletBalance]); // eslint-disable-line react-hooks/exhaustive-deps

  const requireWallet = useCallback((): { session: WalletSession; api: Cip30Api } => {
    const session = wallet;
    const cip30 = apiRef.current;
    if (!session || !cip30) {
      throw new Error("Connect a wallet before you sign.");
    }
    return { session, api: cip30 };
  }, [wallet]);

  const networkMismatch = Boolean(
    wallet && health?.networkId !== null && health?.networkId !== undefined
      ? wallet.networkId !== health.networkId
      : false,
  );

  const buildPayment = useCallback(
    async (
      recipients: PaymentRecipient[],
      options?: { source?: PaymentSource; runId?: string },
    ): Promise<PaymentBuild> => {
      const { session } = requireWallet();
      const useTreasury =
        options?.source === "treasury" ||
        (options?.source !== "agent" && treasury?.deployment?.status === "active");

      try {
        if (useTreasury) {
          const result: TreasuryBuild = await api.spendTreasury({
            payerAddress: session.address,
            recipients,
            ...(options?.runId ? { runId: options.runId } : {}),
          });
          return {
            source: "treasury",
            hash: result.transaction.hash,
            transaction: result.transaction,
          };
        }

        const result: BuildResult = await api.buildDirect({
          payerAddress: session.address,
          recipients,
          ...(options?.runId ? { runId: options.runId } : {}),
        });
        return { source: "agent", hash: result.hash, transaction: result };
      } catch (failure) {
        const message = failure instanceof ApiError ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      }
    },
    [requireWallet, treasury],
  );

  const submitPayment = useCallback(
    async (build: PaymentBuild): Promise<SubmitResult> => {
      const { api: cip30 } = requireWallet();
      try {
        const witnessSet = await signWithWallet(cip30, build.transaction.tx);
        const result = await api.submitTx(build.hash, { witnessSet });
        if (wallet) void refreshWalletBalance(wallet);
        void refreshTreasury();
        return result;
      } catch (failure) {
        const message = failure instanceof ApiError ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      }
    },
    [requireWallet, refreshTreasury, refreshWalletBalance, wallet],
  );

  const approveRun = useCallback(
    async (input: ApprovalRequest): Promise<SignatureProof> => {
      // Connect first when needed. Some wallets only allow `enable()` from a
      // user gesture, and the confirm click is the closest one available.
      const session = wallet ?? (await connect());
      const cip30 = apiRef.current;
      if (!cip30) throw new Error("Connect a wallet before you approve.");
      if (
        health?.networkId !== null &&
        health?.networkId !== undefined &&
        session.networkId !== health.networkId
      ) {
        throw new Error(
          "This wallet is on the wrong network. Switch it to the backend's network, then approve again.",
        );
      }

      const payload = JSON.stringify({
        domain: "bonko",
        action: "approve-run",
        runId: input.runId,
        runName: input.runName,
        totalAda: input.totalAda,
        signerId: input.signerId,
        signerName: input.signerName,
        at: new Date().toISOString(),
      });

      try {
        const proof = await signDataProof(cip30, session.rawAddress, payload);
        return { ...proof, address: session.address, payload, networkId: session.networkId };
      } catch (failure) {
        const message = failure instanceof Error ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      }
    },
    [connect, health?.networkId, wallet],
  );

  const treasuryDeploy = useCallback(
    async (input?: {
      maxOutflowAda?: number;
      maxFeeAda?: number;
      threshold?: number;
      members?: string[];
    }): Promise<PaymentBuild> => {
      const { session } = requireWallet();
      setTreasuryBusy(true);
      try {
        const result = await api.deployTreasury({
          payerAddress: session.address,
          ...input,
        });
        return {
          source: "treasury",
          hash: result.transaction.hash,
          transaction: result.transaction,
        };
      } catch (failure) {
        const message = failure instanceof ApiError ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      } finally {
        setTreasuryBusy(false);
        void refreshTreasury();
      }
    },
    [requireWallet, refreshTreasury],
  );

  const treasuryFund = useCallback(
    async (ada: number): Promise<PaymentBuild> => {
      const { session } = requireWallet();
      setTreasuryBusy(true);
      try {
        const result = await api.fundTreasury({ payerAddress: session.address, ada });
        return {
          source: "treasury",
          hash: result.transaction.hash,
          transaction: result.transaction,
        };
      } catch (failure) {
        const message = failure instanceof ApiError ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      } finally {
        setTreasuryBusy(false);
        void refreshTreasury();
      }
    },
    [requireWallet, refreshTreasury],
  );

  const treasuryClose = useCallback(async (): Promise<PaymentBuild> => {
    const { session } = requireWallet();
    setTreasuryBusy(true);
    try {
      const result = await api.closeTreasury({ payerAddress: session.address });
      return {
        source: "treasury",
        hash: result.transaction.hash,
        transaction: result.transaction,
      };
    } catch (failure) {
      const message = failure instanceof ApiError ? failure.message : String(failure);
      setError(message);
      throw new Error(message);
    } finally {
      setTreasuryBusy(false);
      void refreshTreasury();
    }
  }, [requireWallet, refreshTreasury]);

  const treasuryDiscard = useCallback(async (): Promise<void> => {
    setTreasuryBusy(true);
    try {
      await api.discardTreasury();
      await refreshTreasury();
    } catch (failure) {
      const message = failure instanceof ApiError ? failure.message : String(failure);
      setError(message);
      throw new Error(message);
    } finally {
      setTreasuryBusy(false);
    }
  }, [refreshTreasury]);

  const topup = useCallback(
    async (ada = "1000") => {
      const { session } = requireWallet();
      try {
        await api.topup(session.address, ada);
        await refreshWalletBalance(session);
      } catch (failure) {
        const message = failure instanceof ApiError ? failure.message : String(failure);
        setError(message);
        throw new Error(message);
      }
    },
    [requireWallet, refreshWalletBalance],
  );

  const value = useMemo<ChainApi>(
    () => ({
      online: Boolean(health),
      health,
      error,
      apiBase: apiBase(),
      wallets,
      status,
      wallet,
      balanceAda:
        wallet && !balanceError && !networkMismatch ? adaFromLovelace(wallet.lovelace) : null,
      balanceError,
      balanceChecking,
      balanceSource,
      networkMismatch,
      treasury,
      treasuryBusy,
      connect,
      disconnect,
      refresh,
      refreshBalance,
      refreshTreasury,
      buildPayment,
      submitPayment,
      approveRun,
      treasuryDeploy,
      treasuryFund,
      treasuryClose,
      treasuryDiscard,
      topup,
    }),
    [
      health,
      error,
      wallets,
      status,
      wallet,
      balanceError,
      balanceChecking,
      balanceSource,
      networkMismatch,
      treasury,
      treasuryBusy,
      connect,
      disconnect,
      refresh,
      refreshBalance,
      refreshTreasury,
      buildPayment,
      submitPayment,
      approveRun,
      treasuryDeploy,
      treasuryFund,
      treasuryClose,
      treasuryDiscard,
      topup,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChain(): ChainApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useChain must be used inside ChainProvider");
  return ctx;
}

export type BalanceView = {
  /** ADA available to spend, or null when it is genuinely unknown. */
  value: number | null;
  /** Where the number came from, so the UI can label it honestly. */
  source: "wallet" | "workspace" | "unknown";
};

/**
 * The one place screens ask "how much money is there?".
 *
 * Three cases, and they must not be blurred: no wallet (the workspace sample is
 * all we have), a wallet whose balance we read, and a wallet whose balance we
 * could not read. The last used to render as 0 ADA everywhere, which reads as
 * "you are broke" rather than "we could not check".
 */
export function useSpendable(workspaceBalance: number | null): BalanceView {
  const { wallet, balanceAda, balanceError, networkMismatch } = useChain();
  // A workspace with no address has no balance, and "no address" is not the
  // same as "zero ADA": render an em dash plus a reason, never 0.00.
  if (!wallet) {
    return workspaceBalance === null
      ? { value: null, source: "unknown" }
      : { value: workspaceBalance, source: "workspace" };
  }
  if (networkMismatch || balanceError || balanceAda === null) {
    return { value: null, source: "unknown" };
  }
  return { value: Number(balanceAda), source: "wallet" };
}

export { networkName };
export type { ChainApi };
