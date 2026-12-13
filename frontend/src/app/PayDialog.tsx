/**
 * The signing dialog.
 *
 * One component builds every payment in the app: a payroll run, a one-off, a
 * treasury spend. It shows exactly what the wallet is about to sign, then walks
 * through build → sign → submit so the user always knows which step is running.
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, Check, Loader2, ShieldCheck, Wallet } from "lucide-react";

import { Btn, Modal, Panel } from "./kit";
import { useChain, type PaymentBuild, type PaymentSource, type PaymentRecipient } from "./chain";
import { money } from "./store";
import type { SubmitResult } from "../lib/api";
import { chunk } from "../lib/batches";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  recipients: PaymentRecipient[];
  runId?: string;
  /** `batches` is one entry per submitted transaction, in order. */
  onSuccess: (result: SubmitResult, batches: BatchReceipt[]) => void;
};

export type BatchReceipt = { hash: string; feeLovelace: string };

type Step = "review" | "building" | "signing" | "submitting" | "done";

const STEP_LABEL: Record<Step, string> = {
  review: "Review",
  building: "Building the transaction",
  signing: "Waiting for your wallet",
  submitting: "Submitting to the network",
  done: "Submitted",
};

export function PayDialog({
  open,
  onClose,
  title,
  description,
  recipients,
  runId,
  onSuccess,
}: Props) {
  const {
    wallet,
    wallets,
    status,
    connect,
    networkMismatch,
    treasury,
    buildPayment,
    submitPayment,
  } = useChain();

  const treasuryActive = treasury?.deployment?.status === "active";
  const [source, setSource] = useState<PaymentSource>(treasuryActive ? "treasury" : "agent");
  const [step, setStep] = useState<Step>("review");
  const [build, setBuild] = useState<PaymentBuild | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [batches, setBatches] = useState<BatchReceipt[]>([]);
  const [failedAt, setFailedAt] = useState<number | null>(null);

  const total = useMemo(
    () => recipients.reduce((sum, recipient) => sum + Number(recipient.ada || 0), 0),
    [recipients],
  );

  // A treasury spend goes through one contract call, so only direct wallet
  // payouts are split.
  const plan = useMemo(
    () => (source === "treasury" ? [recipients] : chunk(recipients)),
    [recipients, source],
  );
  const batchTotals = useMemo(
    () => plan.map((group) => group.reduce((sum, r) => sum + Number(r.ada || 0), 0)),
    [plan],
  );

  useEffect(() => {
    if (!open) return;
    setStep("review");
    setBuild(null);
    setResult(null);
    setError(null);
    setBatches([]);
    setFailedAt(null);
    setSource(treasuryActive ? "treasury" : "agent");
  }, [open, treasuryActive]);

  const busy = step === "building" || step === "signing" || step === "submitting";

  /**
   * Submit every batch in order. A failure stops the run: batches already
   * submitted are reported, the rest are left alone, and the caller is *not*
   * told the run settled — partial payment is never success.
   */
  const pay = async (from = 0) => {
    setError(null);
    setFailedAt(null);
    const done: BatchReceipt[] = from > 0 ? [...batches] : [];
    let lastResult: SubmitResult | null = null;
    if (from === 0) setBatches([]);

    try {
      if (!wallet) {
        await connect();
      }
      for (let index = from; index < plan.length; index += 1) {
        setStep("building");
        const next = await buildPayment(plan[index]!, {
          source,
          ...(runId ? { runId } : {}),
        });
        setBuild(next);
        setStep("signing");
        const submitted = await submitPayment(next);
        lastResult = submitted;
        done.push({
          hash: submitted.submittedHash,
          feeLovelace: submitted.transaction.fee,
        });
        setBatches([...done]);
      }
      // Every batch landed. The receipt points at the final transaction and
      // carries the full list.
      if (!lastResult) throw new Error("No transaction was submitted.");
      setResult(lastResult);
      setStep("done");
      onSuccess(lastResult, done);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : String(failure);
      setFailedAt(done.length);
      setError(
        done.length === 0
          ? message
          : `${message} — ${done.length} of ${plan.length} transactions were submitted. Refresh your wallet balance before retrying.`,
      );
      setStep("review");
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={title}
      description={description}
      footer={
        step === "done" ? (
          <Btn size="sm" variant="primary" onClick={onClose}>
            Done
          </Btn>
        ) : (
          <>
            <Btn size="sm" onClick={onClose} disabled={busy}>
              Cancel
            </Btn>
            {!wallet ? (
              <Btn
                size="sm"
                variant="primary"
                disabled={status === "connecting"}
                onClick={() => void connect().catch((failure) => {
                  setError(failure instanceof Error ? failure.message : String(failure));
                })}
              >
                {status === "connecting" ? "Connecting…" : "Connect wallet"}
              </Btn>
            ) : (
              <Btn
                size="sm"
                variant="primary"
                disabled={busy || networkMismatch || recipients.length === 0}
                onClick={() => void pay(failedAt ?? 0)}
                icon={busy ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
              >
                {busy
                  ? STEP_LABEL[step]
                  : failedAt !== null
                    ? `Retry ${plan.length - failedAt} left`
                    : `Sign ${money(total)} ADA`}
              </Btn>
            )}
          </>
        )
      }
    >
      <div className="space-y-3">
        {!wallet && (
          <Panel className="border-line bg-paper-soft p-3">
            <p className="text-[12px] font-semibold text-ink">Connect a wallet to pay</p>
            <p className="mt-1 text-[11.5px] leading-[1.55] text-ink/58">
              Bonko builds the transaction; your wallet signs it. Keys never leave the browser
              extension.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {wallets.length === 0 ? (
                <span className="text-[11px] text-[#8a6420]">
                  No CIP-30 wallet detected. Install Eternl or Lace and reload.
                </span>
              ) : (
                wallets.map((candidate) => (
                  <Btn
                    key={candidate.id}
                    size="sm"
                    onClick={() =>
                      void connect(candidate.id).catch((failure) => {
                        setError(failure instanceof Error ? failure.message : String(failure));
                      })
                    }
                    icon={
                      candidate.icon ? (
                        <img src={candidate.icon} alt="" className="size-4 rounded" />
                      ) : (
                        <Wallet size={12} />
                      )
                    }
                  >
                    {candidate.name}
                  </Btn>
                ))
              )}
            </div>
          </Panel>
        )}

        {wallet && (
          <div className="flex items-center justify-between rounded-lg border border-line bg-paper-soft px-3 py-2 text-[11.5px]">
            <span className="flex items-center gap-1.5 text-ink/60">
              <Wallet size={12} /> {wallet.name}
            </span>
            <span className="font-mono text-ink/50">
              {wallet.address.slice(0, 12)}…{wallet.address.slice(-6)}
            </span>
          </div>
        )}

        {networkMismatch && (
          <p className="flex items-start gap-2 rounded-lg border border-[#e6d3a8] bg-[#fdf6e6] px-3 py-2 text-[11.5px] leading-[1.5] text-[#8a6420]">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            The wallet is on {wallet?.networkId === 1 ? "Mainnet" : "Testnet"}, but the backend is on a
            different network. Switch the wallet network before signing.
          </p>
        )}

        {treasuryActive && (
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-paper-soft p-0.5">
            {[
              { key: "treasury" as const, label: "Treasury", hint: "Smart-wallet spend" },
              { key: "agent" as const, label: "Wallet", hint: "Direct payout" },
            ].map((option) => (
              <button
                key={option.key}
                type="button"
                disabled={busy}
                onClick={() => setSource(option.key)}
                aria-pressed={source === option.key}
                className={`rounded-md px-2 py-1.5 transition-colors ${
                  source === option.key
                    ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.08)]"
                    : "text-ink/58 hover:text-ink/70"
                }`}
              >
                <span className="block text-[11.5px] font-semibold">{option.label}</span>
                <span className="block text-[9.5px] text-ink/50">{option.hint}</span>
              </button>
            ))}
          </div>
        )}

        <div className="rounded-lg border border-line">
          <div className="flex items-center justify-between border-b border-line/70 px-3 py-2">
            <span className="text-[11.5px] font-semibold text-ink">
              {recipients.length} {recipients.length === 1 ? "recipient" : "recipients"}
            </span>
            <span className="text-[12px] font-semibold tabular-nums text-ink">{money(total)} ADA</span>
          </div>
          <ul className="max-h-44 divide-y divide-line/60 overflow-y-auto">
            {recipients.map((recipient, index) => (
              <li
                key={`${recipient.address}-${index}`}
                className="flex items-center justify-between gap-2 px-3 py-1.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-ink">
                    {recipient.name || "Recipient"}
                  </p>
                  <p className="truncate font-mono text-[9.5px] text-ink/45">
                    {recipient.address.slice(0, 14)}…{recipient.address.slice(-6)}
                  </p>
                </div>
                <span className="shrink-0 text-[11.5px] tabular-nums text-ink/75">
                  {Number(recipient.ada || 0).toLocaleString("en-US", {
                    maximumFractionDigits: 6,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {plan.length > 1 && (
          <div className="rounded-lg border border-line">
            <div className="flex items-center justify-between border-b border-line/70 px-3 py-2">
              <span className="text-[11.5px] font-semibold text-ink">
                {plan.length} transactions
              </span>
              <span className="text-[10.5px] text-ink/50">
                split so each stays inside the ledger&apos;s size limit
              </span>
            </div>
            <ul className="divide-y divide-line/60">
              {plan.map((group, index) => {
                const sent = batches[index];
                const failed = failedAt === index;
                return (
                  <li
                    key={index}
                    className="flex items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-ink/70">
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${
                          sent ? "bg-accent" : failed ? "bg-[#9a3b2f]" : "bg-ink/20"
                        }`}
                      />
                      Batch {index + 1}
                      <span className="truncate text-ink/45">
                        · {group.length} {group.length === 1 ? "recipient" : "recipients"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 font-mono text-[10.5px] text-ink/55">
                      {money(batchTotals[index] ?? 0)}
                      {sent && <Check size={10} className="text-accent" strokeWidth={3} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {build && (
          <p className="text-[11px] text-ink/50">
            Network fee {build.transaction.feeAda} ADA ·{" "}
            {build.source === "treasury" ? "paid from the treasury" : "paid from your wallet"}
          </p>
        )}

        {(step === "building" || step === "signing" || step === "submitting") && (
          <p className="flex items-center gap-2 rounded-lg border border-line bg-paper-soft px-3 py-2 text-[11.5px] text-ink/60">
            <Loader2 size={13} className="animate-spin text-brand" />
            {STEP_LABEL[step]}…
            {step === "signing" && " Open your wallet extension if it did not pop up."}
          </p>
        )}

        {result && (
          <div className="rounded-lg border border-brand/25 bg-mint/25 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-brand">
              <Check size={13} strokeWidth={3} /> Submitted
            </p>
            <p className="mt-1 break-all font-mono text-[10px] text-ink/55">
              {result.submittedHash}
            </p>
            <a
              href={result.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
            >
              Open in explorer <ArrowUpRight size={11} />
            </a>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 rounded-lg border border-[#e7c9c1] bg-[#fdf0ed] px-3 py-2 text-[11.5px] leading-[1.5] text-[#8a3427]">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </p>
        )}
      </div>
    </Modal>
  );
}
