import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Avatar } from "../../components/ui";
import { Btn, Money, Panel, PanelHead } from "../kit";
import { lineNet, money, policyLabel, shortDate, useApp } from "../store";
import { useChain } from "../chain";

export function Wallets() {
  const { state, setThreshold } = useApp();
  const {
    wallet: connected,
    wallets,
    status,
    connect,
    disconnect,
    balanceAda,
    balanceError,
    balanceChecking,
    balanceSource,
    health,
    networkMismatch,
    refreshBalance,
    topup,
  } = useChain();
  const [copied, setCopied] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const { wallet } = state;

  const displayAddress = connected?.address || wallet.address;
  // A mismatched network or a failed read means the number is unknown, not zero.
  // With no wallet and no address there is no balance at all: show a dash.
  const chainKnown = Boolean(connected) && !networkMismatch && !balanceError;
  const displayBalance = connected
    ? chainKnown && balanceAda !== null
      ? Number(balanceAda)
      : null
    : wallet.address
      ? wallet.balance
      : null;

  const walletNetwork = connected?.networkId === 1 ? "Mainnet" : "Testnet";
  const workspaceNetwork =
    health?.network === "mainnet"
      ? "Mainnet"
      : health?.network === "preprod"
        ? "Preprod"
        : health?.network === "preview"
          ? "Preview"
          : "a local devnet";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(displayAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const doConnect = async (id?: string) => {
    setWalletError(null);
    try {
      await connect(id);
    } catch (failure) {
      setWalletError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  const committed = state.runs
    .filter((r) => r.status !== "settled")
    .reduce((s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0), 0);

  // Manual moves plus the history the workspace already has.
  const activity = [
    ...(wallet.activity ?? []).map((e) => ({
      id: e.id,
      label: e.kind === "deposit" ? "Deposit" : "Withdrawal",
      meta: e.note || (e.kind === "deposit" ? "Added to wallet" : "Taken out"),
      amount: e.kind === "deposit" ? e.amount : -e.amount,
      at: e.at,
    })),
    ...state.runs
      .filter((r) => r.status === "settled" && r.tx)
      .map((r) => ({
        id: `run-${r.id}`,
        label: r.name,
        meta: `${r.lines.length} recipients`,
        amount: -r.lines.reduce((n, l) => n + lineNet(l), 0),
        at: r.tx!.at,
      })),
    ...state.solo.map((p) => ({
      id: `solo-${p.id}`,
      label: p.name,
      meta: "One-off payment",
      amount: -p.amount,
      at: p.tx.at,
    })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 6);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
          Wallets & policy
        </h1>
        <p className="mt-1.5 text-[12.5px] text-ink/58">
          One funding wallet, one approval rule. Keys never touch Bonko.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Wallet size={14} className="text-ink/55" />
              <h2 className="text-[13px] font-semibold text-ink">Funding wallet</h2>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                connected
                  ? "bg-mint/50 text-brand"
                  : "bg-ink/[0.05] text-ink/55"
              }`}
            >
              <Check size={10} strokeWidth={3} />
              {connected ? `${connected.name} connected` : status === "connecting" ? "Connecting…" : "Not connected"}
            </span>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-[11.5px] text-ink/58">
              {!connected
                ? wallet.address
                  ? "Available balance (workspace)"
                  : "No funding wallet yet"
                : balanceChecking && displayBalance === null
                  ? "Reading this wallet's balance…"
                  : balanceError || networkMismatch
                    ? "Wallet balance unavailable"
                    : "Wallet balance on chain"}
            </p>
            <p className="font-serif mt-1 text-[38px] leading-none tracking-[-0.02em] text-ink">
              {displayBalance === null ? (
                <span className="text-ink/35">—</span>
              ) : (
                <Money value={displayBalance} />
              )}
            </p>
            {displayBalance !== null && balanceSource === "chain" && (
              <p className="mt-1.5 text-[10.5px] text-ink/45">Summed across the addresses your wallet revealed.</p>
            )}

            {displayAddress && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-paper-soft px-3 py-2">
                <span className="font-mono text-[10.5px] break-all text-ink/55">{displayAddress}</span>
                <Btn
                  size="sm"
                  variant="quiet"
                  className="ml-auto"
                  onClick={copy}
                  icon={copied ? <Check size={12} /> : <Copy size={12} />}
                >
                  {copied ? "Copied" : "Copy"}
                </Btn>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!connected ? (
                wallets.length > 0 ? (
                  wallets.map((candidate) => (
                    <Btn
                      key={candidate.id}
                      size="sm"
                      variant="primary"
                      disabled={status === "connecting"}
                      onClick={() => void doConnect(candidate.id)}
                      icon={<PlugZap size={12} />}
                    >
                      Connect {candidate.name}
                    </Btn>
                  ))
                ) : (
                  <span className="text-[11.5px] text-[#8a6420]">
                    No CIP-30 wallet found. Install Eternl or Lace and reload.
                  </span>
                )
              ) : (
                <>
                  <Btn size="sm" onClick={() => void refreshBalance()} icon={<RefreshCw size={12} />}>
                    Refresh
                  </Btn>
                  <Btn size="sm" variant="quiet" onClick={disconnect}>
                    Disconnect
                  </Btn>
                  {health?.provider === "yaci" && (
                    <Btn
                      size="sm"
                      variant="quiet"
                      icon={<PlugZap size={12} />}
                      onClick={() =>
                        void topup("1000").catch((failure) => {
                          setWalletError(
                            failure instanceof Error ? failure.message : String(failure),
                          );
                        })
                      }
                    >
                      Faucet +1,000 ADA
                    </Btn>
                  )}
                </>
              )}
            </div>

            {networkMismatch && (
              <p className="mt-2 text-[11px] text-[#8a3427]">
                This wallet is on {walletNetwork}, but Bonko is on {workspaceNetwork}. ADA on{" "}
                {walletNetwork} cannot be read or spent here — switch the network in your wallet,
                then press Refresh.
              </p>
            )}
            {balanceError && !networkMismatch && (
              <p className="mt-2 text-[11px] text-[#8a3427]">{balanceError}</p>
            )}
            {walletError && <p className="mt-2 text-[11px] text-[#8a3427]">{walletError}</p>}

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["Committed", `${money(committed)}`, "open runs"],
                [
                  "Available",
                  displayBalance === null
                    ? "—"
                    : money(Math.max(0, displayBalance - committed)),
                  "not yet promised",
                ],
                ["Network fee", "0.17", "per settlement"],
              ].map(([label, value, note]) => (
                <div key={label} className="rounded-lg border border-line/80 px-3 py-2.5">
                  <p className="text-[11px] text-ink/55">{label}</p>
                  <p className="mt-1 text-[14px] font-semibold tabular-nums text-ink">{value}</p>
                  <p className="mt-0.5 text-[10.5px] text-ink/50">{note}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {[
                ["Deposit ADA", "Send ADA from another wallet into this one"],
                ["Withdraw", "Move settled funds to an address you control"],
              ].map(([label, why]) => (
                <span key={label} className="relative">
                  <Btn
                    size="sm"
                    disabled
                    aria-disabled="true"
                    title={`${why}. Coming soon.`}
                    className="opacity-55"
                  >
                    {label}
                  </Btn>
                  <span className="ml-1.5 align-middle text-[10px] font-semibold tracking-wide text-ink/40 uppercase">
                    Soon
                  </span>
                </span>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] leading-[1.5] text-ink/50">
              {connected
                ? "The balance above is read from the chain. Manual deposits and withdrawals are not built yet — top up from your wallet app instead."
                : "Connect a CIP-30 wallet to see its real balance and sign payments. Without one you can still prepare runs and one-offs."}
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title="Approval policy"
            meta={policyLabel(wallet.policy)}
            action={
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/58">
                <ShieldCheck size={12} /> Enforced
              </span>
            }
          />
          <ul className="divide-y divide-line/60">
            {wallet.policy.signers.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <Avatar initials={s.initials} tint={s.tint} size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-ink">{s.name}</p>
                  <p className="text-[11px] text-ink/55">{s.role}</p>
                </div>
                <span className="font-mono text-[10px] text-ink/30">
                  {s.id.replace("s", "key-")}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line/70 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-ink/60">Signatures required</span>
              <div className="flex items-center gap-0.5 rounded-lg border border-line bg-paper-soft p-0.5">
                {Array.from({ length: wallet.policy.signers.length }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setThreshold(n)}
                    aria-pressed={wallet.policy.threshold === n}
                    className={`size-6 rounded-md text-[11.5px] font-semibold transition-colors ${
                      wallet.policy.threshold === n
                        ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.06)]"
                        : "text-ink/55 hover:text-ink/70"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 flex items-start gap-2 text-[11px] leading-[1.5] text-ink/58">
              <KeyRound size={12} className="mt-0.5 shrink-0" />
              {wallet.policy.signers.length <= 1
                ? "One key signs and settles. Add approvers in Settings if you need a multisig."
                : "Each signer uses their own wallet. Bonko stores the policy and the signature record, never the keys."}
            </p>
          </div>
        </Panel>
      </div>

      <TreasuryPanel />

      <Panel className="overflow-hidden">
        <PanelHead
          title="Wallet activity"
          meta={`${activity.length ? `${activity.length} recent` : "Nothing yet"}`}
        />
        {activity.length === 0 ? (
          <p className="px-4 py-6 text-center text-[12px] text-ink/55">
            Deposits, withdrawals and settlements will show up here.
          </p>
        ) : (
          <ul className="divide-y divide-line/60">
            {activity.map((row) => (
              <li key={row.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                    row.amount >= 0 ? "bg-mint/60 text-brand" : "bg-ink/[0.05] text-ink/58"
                  }`}
                >
                  {row.amount >= 0 ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-ink">{row.label}</p>
                  <p className="truncate text-[10.5px] text-ink/55">{row.meta}</p>
                </div>
                <span className="shrink-0 text-right">
                  <span
                    className={`block text-[12px] font-semibold tabular-nums ${
                      row.amount >= 0 ? "text-brand" : "text-ink/70"
                    }`}
                  >
                    {row.amount >= 0 ? "+" : "−"}
                    {money(Math.abs(row.amount))}
                  </span>
                  <span className="block text-[10px] text-ink/50">
                    {row.at.length > 10 ? shortDate(row.at) : shortDate(`${row.at}T09:00:00`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelHead title="How a settlement works" meta="Cardano, in three steps" />
        <div className="grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
          {[
            ["Build", "Every recipient becomes one output. Bonko checks the batch against your balance before anything is signed."],
            ["Sign", "Your policy decides how many signatures are needed. Each one comes from a signer's own wallet."],
            ["Settle", "One transaction pays everyone. The receipt carries the hash, block and fee for your books."],
          ].map(([title, body], i) => (
            <div key={title} className="rounded-lg border border-line/80 bg-paper-soft p-3.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
                {i + 1}
              </span>
              <p className="mt-2.5 text-[12.5px] font-semibold text-ink">{title}</p>
              <p className="mt-1 text-[11.5px] leading-[1.5] text-ink/58">{body}</p>
            </div>
          ))}
        </div>
      </Panel>

    </div>
  );
}

/* ------------------------------------------------------------- treasury */

/**
 * The treasury is built but not shipped: the contracts compile and the
 * transactions are wired, nothing has been deployed or audited. It stays
 * visible as a labelled preview instead of pretending to be usable.
 */
function TreasuryPanel() {
  return (
    <Panel className="overflow-hidden">
      <PanelHead
        title="Treasury"
        meta="On-chain spending policy"
        action={
          <span className="inline-flex items-center gap-1 rounded-md bg-ink/[0.05] px-2 py-1 text-[10px] font-semibold tracking-wide text-ink/45 uppercase">
            Soon
          </span>
        }
      />
      <div className="p-4">
        <p className="max-w-[560px] text-[11.5px] leading-[1.6] text-ink/58">
          Instead of paying from a wallet, a run can spend from a treasury: a smart
          wallet whose contracts cap each payout, release ADA only to key-controlled
          recipients, and require your signer threshold. The validators are written
          and pass their test suite, but nothing is deployed or audited.
        </p>
        <p className="mt-2 flex items-start gap-2 text-[11px] leading-[1.5] text-ink/50">
          <ShieldCheck size={12} className="mt-0.5 shrink-0" />
          Until it ships, payments are signed straight from your connected wallet.
        </p>
      </div>
    </Panel>
  );
}
