/**
 * How deep a real transaction is.
 *
 * A payroll receipt is only trustworthy if it says whether the transaction is
 * actually in a block. This asks the backend (`/api/chain/tx`) and shows one of
 * four honest states:
 *
 *   - pending     the provider has not seen the hash yet (mempool)
 *   - confirmed   in a block, with the depth counted from that block
 *   - unknown     the provider did not answer; we do not guess
 *   - sample      seeded history, which was never on chain
 *
 * Seeded and sample receipts never call the API, so the demo does not pretend
 * a made-up hash exists.
 */

import { useEffect, useState } from "react";

import { api, ApiError, type TxStatus } from "../lib/api";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; status: TxStatus }
  | { kind: "error"; message: string };

/** Re-check while a transaction is still shallow; stop once it is settled. */
const POLL_MS = 20_000;
const SETTLED_AT = 3;

export function useConfirmations(hash: string | null, { sample = false, active = true } = {}) {
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    if (!active || !hash || sample) {
      setState({ kind: "idle" });
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const read = async () => {
      setState((current) => (current.kind === "ok" ? current : { kind: "loading" }));
      try {
        const status = await api.txStatus(hash);
        if (cancelled) return;
        setState({ kind: "ok", status });
        // Keep polling a mempool hash and a shallow one; a deep one is final.
        const waiting = !status.found || status.confirmations < SETTLED_AT;
        if (waiting) timer = window.setTimeout(read, POLL_MS);
      } catch (error) {
        if (cancelled) return;
        const failure = error as unknown;
        const message =
          failure instanceof ApiError ? failure.message : "The backend did not answer.";
        setState({ kind: "error", message });
        // A provider hiccup is worth retrying; a bad hash is not.
        if (!/32-byte/.test(message)) timer = window.setTimeout(read, POLL_MS * 3);
      }
    };

    void read();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [hash, sample, active]);

  return state;
}

/** One line for a receipt: "Confirmed · 12 blocks" and so on. */
export function confirmationLabel(state: State): string {
  if (state.kind === "ok") {
    const { status } = state;
    if (!status.found) return "Pending · not in a block yet";
    const depth = status.confirmations;
    return `Confirmed · ${depth} ${depth === 1 ? "block" : "blocks"}`;
  }
  if (state.kind === "error") return "Confirmations unknown";
  return "Checking confirmations…";
}
