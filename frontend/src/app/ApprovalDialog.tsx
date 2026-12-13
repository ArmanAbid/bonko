/**
 * The approval confirm step.
 *
 * An approval is only recorded after the wallet has signed the run details.
 * This dialog shows exactly what is being approved, then opens the CIP-30
 * wallet's own popup. No ADA moves here — settling is a separate signature.
 */

import { useEffect, useState } from "react";
import { KeyRound, Loader2, ShieldCheck, Wallet } from "lucide-react";

import { Avatar } from "../components/ui";
import { Btn, Money, Modal } from "./kit";
import { shortAddress } from "../lib/wallet";

type Signer = { name: string; role: string; initials: string; tint: string };

export function ApprovalDialog({
  open,
  runName,
  totalAda,
  recipientCount,
  signedCount,
  threshold,
  signer,
  wallet,
  onClose,
  onConfirm,
}: {
  open: boolean;
  runName: string;
  totalAda: number;
  recipientCount: number;
  signedCount: number;
  threshold: number;
  signer: Signer | null;
  wallet: { name: string; address: string } | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBusy(false);
      setError(null);
    }
  }, [open, signer?.name]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Confirm approval"
      description={signer ? `Approve this run as ${signer.name}.` : undefined}
      footer={
        <>
          <Btn size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Btn>
          <Btn
            size="sm"
            variant="primary"
            onClick={() => void confirm()}
            disabled={busy || !signer}
            icon={
              busy ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <KeyRound size={12} />
              )
            }
          >
            {busy
              ? "Check your wallet…"
              : wallet
                ? "Confirm with wallet"
                : "Connect & confirm"}
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <dl className="divide-y divide-line/70 rounded-lg border border-line bg-paper-soft px-3.5">
          {[
            ["Run", runName],
            ["Recipients", `${recipientCount}`],
            ["Approval", `${signedCount + 1} of ${threshold}`],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-[11.5px] text-ink/55">{label}</dt>
              <dd className="truncate text-[12px] font-medium text-ink">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-[11.5px] text-ink/55">Amount</dt>
            <dd className="text-[12px] font-semibold tabular-nums text-ink">
              <Money value={totalAda} />
            </dd>
          </div>
        </dl>

        {signer && (
          <div className="flex items-center gap-2.5 rounded-lg border border-line px-3.5 py-2.5">
            <Avatar initials={signer.initials} tint={signer.tint} size={28} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold text-ink">
                Signing as {signer.name}
              </p>
              <p className="text-[11px] text-ink/55">{signer.role}</p>
            </div>
            <ShieldCheck size={14} className="shrink-0 text-brand" />
          </div>
        )}

        <div className="rounded-lg border border-line px-3.5 py-2.5">
          <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink/70">
            <Wallet size={12} className="text-ink/45" />
            {wallet ? (
              <span className="truncate">
                {wallet.name}
                <span className="ml-1.5 font-mono text-[10.5px] text-ink/45">
                  {shortAddress(wallet.address, 10, 6)}
                </span>
              </span>
            ) : (
              "No wallet connected"
            )}
          </p>
          <p className="mt-1.5 text-[11px] leading-[1.55] text-ink/55">
            Your wallet opens its own window to sign this approval. No ADA moves — settling
            is a separate signature. The signature is stored on the run as proof.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[#e7c9c1] bg-[#fdf0ed] px-3 py-2 text-[11px] leading-[1.5] text-[#8a3427]"
          >
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
