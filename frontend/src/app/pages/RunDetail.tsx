import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleDashed,
  Copy,
  Gift,
  MinusCircle,
  Download,
  ExternalLink,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Avatar } from "../../components/ui";
import {
  Btn,
  CheckLine,
  Empty,
  Field,
  LinkBtn,
  Modal,
  Money,
  Panel,
  PanelHead,
  Select,
  Status,
} from "../kit";
import {
  adjustmentDelta,
  lineNet,
  longDate,
  money,
  useApp,
  type Adjustment,
  type Line,
  type Signer,
} from "../store";
import { navigate } from "../router";
import { PayDialog } from "../PayDialog";
import { ApprovalDialog } from "../ApprovalDialog";
import { transactionCount } from "../../lib/batches";
import { adaFromLovelace } from "../../lib/api";
import { confirmationLabel, useConfirmations } from "../confirmations";
import { useChain, useSpendable } from "../chain";

const stageOf = { draft: 0, review: 1, approved: 2, settled: 3 } as const;
const stepLabels = ["Prepare", "Check", "Authorize", "Settle"];

export function RunDetail({ id }: { id: string }) {
  const { wallet: connected, approveRun } = useChain();
  const {
    view,
    state,
    submitRun,
    signRun,
    settleRun,
    addRecipient,
    removeRecipient,
    setLineAmount,
    setLineBasis,
    setLineNote,
    setLineAdjust,
    adjustRun,
    renameRun,
    duplicateRun,
    deleteRun,
  } = useApp();
  // null: the connected wallet's balance could not be read.
  const spend = useSpendable(state.wallet.address ? state.wallet.balance : null);
  const [adding, setAdding] = useState(false);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Line[] | null>(null);
  const [showEveryone, setShowEveryone] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settling, setSettling] = useState(false);
  const [approving, setApproving] = useState<Signer | null>(null);
  const detail = view(id);
  // Real receipts ask the chain; seeded ones say so instead of faking depth.
  const txState = useConfirmations(detail?.run.tx?.hash ?? null, {
    sample: Boolean(detail?.run.tx?.sample),
  });

  // A team run offers that team first. "Everyone" stays one click away for a guest.
  const runTeam =
    detail?.run.scope?.kind === "team"
      ? state.teams.find((t) => t.id === detail.run.scope?.teamId)
      : undefined;

  const pool = useMemo(() => {
    const inRun = new Set(detail?.lines.map((line) => line.personId) ?? []);
    const q = recipientQuery.trim().toLowerCase();
    return state.people.filter(
      (p) =>
        !p.archived &&
        !inRun.has(p.id) &&
        (!q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q)),
    );
  }, [state.people, detail, recipientQuery]);

  const available = useMemo(
    () =>
      !runTeam || showEveryone
        ? pool
        : pool.filter((p) => p.teamId === runTeam.id),
    [pool, runTeam, showEveryone],
  );
  const elsewhere = runTeam ? pool.filter((p) => p.teamId !== runTeam.id).length : 0;

  if (!detail) {
    return (
      <Panel>
        <Empty
          title="That run doesn't exist"
          body="It may have been removed. Head back to the list to pick another cycle."
          action={
            <LinkBtn href="#/app/runs" size="sm">
              All runs
            </LinkBtn>
          }
        />
      </Panel>
    );
  }

  const { run, lines, total, checks: baseChecks, teams, bonusTotal, deductionTotal } = detail;
  // null: the connected wallet's balance could not be read. That is not zero,
  // and it must not block a run the person may well be able to fund.
  const fundingBalance = spend.value;
  const funded = fundingBalance === null ? true : fundingBalance >= total;
  const free =
    fundingBalance === null ? null : Math.round((fundingBalance - total) * 100) / 100;
  const checks = baseChecks.map((check) =>
    check.id === "funds"
      ? {
          ...check,
          ok: funded,
          detail:
            fundingBalance === null
              ? "Wallet balance unavailable — connect or refresh in Wallets"
              : funded
                ? `${money(total)} ADA against ${money(fundingBalance)} ADA`
                : "Top up the connected wallet",
        }
      : check,
  );
  const failing = checks.filter((check) => !check.ok).length;
  const stage = stageOf[run.status];
  const threshold = state.wallet.policy.threshold;
  const editable = run.status !== "settled";

  const applyAdjust = (pct: number) => {
    if (!Number.isFinite(pct) || pct === 0) return;
    setSnapshot(run.lines.map((line) => ({ ...line })));
    adjustRun(run.id, pct);
  };

  const undoAdjust = () => {
    if (!snapshot) return;
    snapshot.forEach((line) => setLineAmount(run.id, line.personId, line.amount));
    setSnapshot(null);
  };

  /**
   * The connected wallet signs the run details, and only then does the
   * approval count. One wallet is one approver, so a key that already signed
   * cannot satisfy a second seat in a multisig policy.
   */
  const confirmApproval = async () => {
    if (!approving) return;
    const proof = await approveRun({
      runId: run.id,
      runName: run.name,
      totalAda: money(total),
      signerId: approving.id,
      signerName: approving.name,
    });
    const clash = run.signatures.find((signature) => signature.proof?.key === proof.key);
    if (clash) {
      const other =
        state.wallet.policy.signers.find((signer) => signer.id === clash.signerId)?.name ??
        "another approver";
      throw new Error(
        `This wallet already approved as ${other}. A second approval needs a different approver's wallet.`,
      );
    }
    signRun(run.id, approving.id, proof);
    setApproving(null);
  };

  const exportCsv = () => {
    const rows = [
      ["name", "role", "kind", "team", "basis", "wallet", "base", "adjustment", "adjustment_reason", "net", "asset"],
      ...lines.map((l) => [
        l.person.name,
        l.person.role,
        l.person.kind,
        l.team?.name ?? "",
        l.basis,
        l.person.wallet,
        l.amount.toFixed(2),
        adjustmentDelta(l).toFixed(2),
        l.adjust?.reason ?? "",
        lineNet(l).toFixed(2),
        "ADA",
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${run.name.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <a
          href="#/app/runs"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink/58 transition-colors hover:text-ink"
        >
          <ArrowLeft size={12} /> Payment runs
        </a>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="sr-only">{run.name}</h1>
              <RunName
                value={run.name}
                onCommit={(name) => renameRun(run.id, { name })}
              />
              <Status status={run.status} />
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-ink/58">
              <span>
                {run.period} · {lines.length} recipients · created {longDate(run.createdAt)}
              </span>
              {runTeam && (
                <span className="inline-flex items-center gap-1 rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-[10.5px] font-medium text-ink/55">
                  <UsersRound size={10} /> {runTeam.name}
                  {lines.filter((l) => l.person.teamId !== runTeam.id).length > 0
                    ? ` + ${lines.filter((l) => l.person.teamId !== runTeam.id).length} outside`
                    : " only"}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Btn
              size="sm"
              icon={<Copy size={12} />}
              onClick={() => {
                const nextId = duplicateRun(run.id);
                if (nextId) navigate(`/app/runs/${nextId}`);
              }}
            >
              Duplicate
            </Btn>
            <Btn size="sm" icon={<Download size={12} />} onClick={exportCsv}>
              Export CSV
            </Btn>
            {run.status !== "settled" && (
              <Btn
                size="sm"
                variant="ghost"
                className="text-ink/58 hover:text-[#8a3427]"
                title="Delete this run"
                onClick={() => setConfirmDelete(true)}
                icon={<Trash2 size={12} />}
              >
                Delete
              </Btn>
            )}
            {run.status === "draft" && (
              <Btn
                variant="primary"
                size="sm"
                disabled={failing > 0}
                onClick={() => submitRun(run.id)}
                title={failing ? "Clear the failing checks first" : undefined}
              >
                Submit for checks <ArrowRight size={13} />
              </Btn>
            )}
            {run.status === "approved" && (
              <Btn variant="primary" size="sm" onClick={() => setSettling(true)}>
                Settle {money(total)} ADA
              </Btn>
            )}
            {run.status === "settled" && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint/50 px-2.5 text-[12px] font-semibold text-brand">
                <Check size={12} strokeWidth={3} /> Settled
              </span>
            )}
          </div>
        </div>
      </div>

      {/* stepper */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white px-3 py-2.5">
        {stepLabels.map((label, i) => {
          const done = i < stage || run.status === "settled";
          const active = i === stage && run.status !== "settled";
          return (
            <div key={label} className="flex min-w-0 flex-1 items-center gap-2">
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  done
                    ? "bg-brand text-white"
                    : active
                      ? "bg-mint text-brand ring-1 ring-brand/25"
                      : "bg-ink/[0.06] text-ink/50"
                }`}
              >
                {done ? <Check size={10} strokeWidth={3.5} /> : i + 1}
              </span>
              <span
                className={`truncate text-[12px] ${
                  active ? "font-semibold text-ink" : done ? "text-ink/55" : "text-ink/50"
                }`}
              >
                {label}
              </span>
              {i < stepLabels.length - 1 && (
                <span className={`h-px flex-1 ${done ? "bg-brand/25" : "bg-line"}`} />
              )}
            </div>
          );
        })}
      </div>

      {run.status === "review" || run.status === "approved" ? (
        <p className="-mt-1 px-1 text-[11px] text-[#8a6420]">
          Editing any line returns this run to draft and clears its approvals.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0 space-y-4">
          <Panel className="overflow-hidden">
            <PanelHead
              title="Recipients"
              meta={`${lines.length} people · ${teams} ${teams === 1 ? "team" : "teams"} · ${money(total)} ADA`}
              action={
                run.status !== "settled" && (
                  <Btn size="sm" icon={<Plus size={12} />} onClick={() => setAdding(true)}>
                    Add
                  </Btn>
                )
              }
            />
            {editable && (
              <AdjustBar
                onAdjust={applyAdjust}
                onUndo={snapshot ? undoAdjust : undefined}
                count={lines.length}
              />
            )}
            {lines.length === 0 ? (
              <Empty
                title="Nobody in this run yet"
                body="Add people from your directory, or create them first if they're new."
                action={
                  <Btn size="sm" onClick={() => setAdding(true)}>
                    <Plus size={12} /> Add recipient
                  </Btn>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line/70 text-[11px] text-ink/55">
                      <th className="px-4 py-2 font-medium">Person</th>
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">Basis</th>
                      <th className="hidden px-3 py-2 font-medium md:table-cell">Wallet</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => (
                      <tr
                        key={line.personId}
                        className="border-b border-line/50 last:border-0 hover:bg-paper-deep/30"
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              initials={line.person.initials}
                              tint={line.person.tint}
                              size={28}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-[12.5px] font-semibold text-ink">
                                {line.person.name}
                              </p>
                              <p className="truncate text-[11px] text-ink/55">
                                {line.person.role}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-3 py-2 sm:table-cell">
                          {editable ? (
                            <div className="space-y-0.5">
                              <TextCell
                                value={line.basis}
                                placeholder="Pay basis"
                                onCommit={(v) => setLineBasis(run.id, line.personId, v)}
                                className="w-[128px] text-[11.5px] text-ink/70"
                              />
                              <TextCell
                                value={line.note ?? ""}
                                placeholder="Reference"
                                onCommit={(v) => setLineNote(run.id, line.personId, v)}
                                className="w-[128px] font-mono text-[10px] text-ink/55"
                              />
                            </div>
                          ) : (
                            <>
                              <span className="text-[11.5px] text-ink/55">{line.basis}</span>
                              {line.note && (
                                <span className="mt-0.5 block font-mono text-[10px] text-ink/50">
                                  {line.note}
                                </span>
                              )}
                            </>
                          )}
                        </td>
                        <td className="hidden px-3 py-2.5 md:table-cell">
                          <span className="font-mono text-[10.5px] text-ink/55">
                            {line.person.wallet}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex flex-col items-end">
                            <span className="inline-flex items-center justify-end">
                              {editable ? (
                                <AmountCell
                                  value={line.amount}
                                  onCommit={(n) => setLineAmount(run.id, line.personId, n)}
                                />
                              ) : (
                                <Money value={line.amount} className="text-[12px] font-medium text-ink" />
                              )}
                              <span className="text-[10px] font-medium text-ink/30">ADA</span>
                            </span>
                            {line.adjust && (
                              <AdjustNote line={line} net={lineNet(line)} />
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {run.status !== "settled" && (
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                onClick={() => setAdjustFor(line.personId)}
                                aria-label={
                                  line.adjust
                                    ? `Edit bonus or deduction for ${line.person.name}`
                                    : `Add bonus or deduction for ${line.person.name}`
                                }
                                className={`rounded p-1 transition-colors hover:bg-ink/5 hover:text-ink/60 ${
                                  line.adjust
                                    ? adjustmentDelta(line) >= 0
                                      ? "text-brand/70"
                                      : "text-[#9a3b2f]/70"
                                    : "text-ink/20"
                                }`}
                              >
                                <Gift size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeRecipient(run.id, line.personId)}
                                aria-label={`Remove ${line.person.name}`}
                                className="rounded p-1 text-ink/20 transition-colors hover:bg-ink/5 hover:text-ink/60"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line bg-paper-soft">
                      <td className="px-4 py-2.5" colSpan={3}>
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-[12px] font-semibold text-ink">Batch total</span>
                          {(bonusTotal > 0 || deductionTotal < 0) && (
                            <span className="text-[11px] text-ink/55">
                              incl. {bonusTotal > 0 ? `+${money(bonusTotal)} bonus` : ""}
                              {bonusTotal > 0 && deductionTotal < 0 ? " · " : ""}
                              {deductionTotal < 0 ? `−${money(Math.abs(deductionTotal))} deductions` : ""}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={total} className="text-[13px] font-semibold text-ink" />
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHead
              title="Checks"
              meta={
                failing
                  ? `${failing} ${failing === 1 ? "check needs" : "checks need"} attention`
                  : "Everything passes"
              }
              action={
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold ${
                    failing ? "bg-[#b8862b]/12 text-[#8a6420]" : "bg-mint/50 text-brand"
                  }`}
                >
                  {failing ? <CircleDashed size={11} /> : <Check size={11} strokeWidth={3} />}
                  {checks.length - failing}/{checks.length}
                </span>
              }
            />
            <div className="grid gap-x-6 px-4 py-1.5 sm:grid-cols-2">
              {checks.map((c) => (
                <CheckLine key={c.id} ok={c.ok} label={c.label} detail={c.detail} />
              ))}
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          {/* approvals */}
          <Panel>
            <PanelHead
              title="Approvals"
              meta={`${threshold} of ${state.wallet.policy.signers.length} approvals`}
              action={
                <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/58">
                  <ShieldCheck size={12} />{" "}
                  {run.signatures.length ? "Wallet signed" : "Wallet confirms"}
                </span>
              }
            />
            <ul className="divide-y divide-line/60">
              {state.wallet.policy.signers.map((signer) => {
                const signature = run.signatures.find((s) => s.signerId === signer.id);
                return (
                  <li key={signer.id} className="flex items-center gap-2.5 px-4 py-2.5">
                    <Avatar initials={signer.initials} tint={signer.tint} size={26} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-ink">{signer.name}</p>
                      <p className="text-[11px] text-ink/55">{signer.role}</p>
                    </div>
                    {signature ? (
                      <span
                        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-brand"
                        title={
                          signature.proof
                            ? `Wallet signature ${signature.proof.signature.slice(0, 16)}…`
                            : "Recorded approval"
                        }
                      >
                        <Check size={11} strokeWidth={3} /> Approved
                      </span>
                    ) : run.status === "review" && run.signatures.length < threshold ? (
                      <Btn
                        size="sm"
                        variant="primary"
                        onClick={() => setApproving(signer)}
                      >
                        Approve
                      </Btn>
                    ) : run.status === "approved" || run.status === "settled" ? (
                      <span className="text-[11px] text-ink/30">Not needed</span>
                    ) : (
                      <span className="text-[11px] text-ink/30">Waiting</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-line/70 px-4 py-2.5">
              <p className="text-[11px] leading-[1.5] text-ink/55">
                Each approval opens your CIP-30 wallet to sign the run details. No ADA
                moves here; the wallet signs the payment once, when the run settles.
              </p>
            </div>
          </Panel>

          {/* funding */}
          <Panel className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold text-ink">Funding</p>
              <Wallet size={14} className="text-ink/30" />
            </div>
            <div className="mt-2 space-y-1.5 text-[11.5px]">
              <div className="flex justify-between">
                <span className="text-ink/58">Wallet balance</span>
                <span className="tabular-nums text-ink/80">
                  {fundingBalance === null ? "—" : `${money(fundingBalance)} ADA`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/58">This run</span>
                <span className="tabular-nums text-ink/80">−{money(total)} ADA</span>
              </div>
              <div className="flex justify-between border-t border-line/70 pt-1.5">
                <span className="text-ink/58">Left after</span>
                <span className={`tabular-nums font-medium ${funded ? "text-ink" : "text-[#9a3b2f]"}`}>
                  {free === null ? "—" : `${money(free)} ADA`}
                </span>
              </div>
            </div>
            {fundingBalance === null && (
              <p className="mt-2 rounded-md bg-[#b8862b]/10 px-2 py-1.5 text-[11px] text-[#8a6420]">
                Balance unavailable. Open Wallets to reconnect or refresh before settling.
              </p>
            )}
            {!funded && (
              <p className="mt-2 rounded-md bg-[#b8862b]/10 px-2 py-1.5 text-[11px] text-[#8a6420]">
                Not enough to cover this run. Top up before settling.
              </p>
            )}
          </Panel>

          {/* receipt */}
          <Panel>
            <PanelHead
              title="Receipt"
              meta={run.tx ? (run.tx.sample ? "Sample receipt · not on chain" : "On Cardano") : "Appears after settlement"}
            />
            {run.tx ? (
              <div className="p-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-full bg-mint text-brand">
                    <Check size={16} strokeWidth={3} />
                  </span>
                  <div>
                    <p className="text-[12.5px] font-semibold text-ink">
                      {money(total)} ADA settled
                    </p>
                    <p className="text-[11px] text-ink/55">
                      {run.signatures.length}{" "}
                      {run.signatures.length === 1 ? "approval" : "approvals"} ·{" "}
                      {run.tx.batches?.length
                        ? `${run.tx.batches.length} transactions`
                        : "one transaction"}
                    </p>
                  </div>
                </div>
                <dl className="mt-3 space-y-1.5 border-t border-line/70 pt-2.5 text-[11px]">
                  {[
                    run.tx.batches?.length
                      ? ["Transactions", `${run.tx.batches.length} batches`]
                      : ["Transaction", `${run.tx.hash.slice(0, 8)}…${run.tx.hash.slice(-4)}`],
                    [
                      "Block",
                      run.tx.sample
                        ? "sample"
                        : txState.kind === "ok" && txState.status.blockHeight !== null
                          ? txState.status.blockHeight.toLocaleString("en-US")
                          : "pending",
                    ],
                    ["Depth", run.tx.sample ? "not on chain" : confirmationLabel(txState)],
                    ["Network fee", `${run.tx.fee} ADA`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-ink/55">{k}</dt>
                      <dd className="truncate font-mono text-ink/70">{v}</dd>
                    </div>
                  ))}
                </dl>
                {run.tx.batches && run.tx.batches.length > 1 && (
                  <ul className="mt-2 space-y-1 border-t border-line/70 pt-2">
                    {run.tx.batches.map((batch, index) => (
                      <li key={batch.hash} className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-ink/45">#{index + 1}</span>
                        <a
                          href={`https://preprod.cardanoscan.io/transaction/${batch.hash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate font-mono text-[10px] text-ink/60 hover:text-brand hover:underline"
                          title={batch.hash}
                        >
                          {batch.hash.slice(0, 10)}…{batch.hash.slice(-6)}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Btn size="sm" icon={<Download size={11} />} onClick={exportCsv}>
                    CSV
                  </Btn>
                  <LinkBtn href="#/app/wallets" size="sm" icon={<ExternalLink size={11} />}>
                    Wallet
                  </LinkBtn>
                </div>
              </div>
            ) : (
              <div className="px-4 py-5">
                <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center">
                  <FileText size={16} className="mx-auto text-ink/25" />
                  <p className="mt-1.5 text-[11.5px] leading-[1.5] text-ink/55">
                    {run.status === "draft"
                      ? `Submit the run, then ${threshold === 1 ? "one approval" : `${threshold} approvals`} unlock settlement.`
                      : run.status === "review"
                        ? `${detail.signaturesNeeded} more ${detail.signaturesNeeded === 1 ? "approval" : "approvals"} before this can settle.`
                        : "Approved. Settle when you're ready — the wallet signs at that point."}
                  </p>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <AdjustDialog
        open={adjustFor !== null}
        line={lines.find((l) => l.personId === adjustFor)}
        onClose={() => setAdjustFor(null)}
        onSave={(adjust) => {
          if (adjustFor) setLineAdjust(run.id, adjustFor, adjust);
          setAdjustFor(null);
        }}
      />

      <Modal
        open={adding}
        onClose={() => {
          setAdding(false);
          setRecipientQuery("");
          setShowEveryone(false);
        }}
        title="Add recipients"
        description={
          runTeam
            ? `${runTeam.name} only, unless you switch to everyone.`
            : "Everyone in your directory who isn't in this run yet."
        }
        footer={
          <Btn
            size="sm"
            onClick={() => {
              setAdding(false);
              setRecipientQuery("");
              setShowEveryone(false);
            }}
          >
            Done
          </Btn>
        }
      >
        {runTeam && (
          <div className="mb-2.5 flex items-center gap-1 rounded-lg border border-line bg-paper-soft p-0.5">
            <button
              type="button"
              onClick={() => setShowEveryone(false)}
              aria-pressed={!showEveryone}
              className={`h-7 flex-1 rounded-md px-2 text-[11.5px] font-semibold transition-colors ${
                !showEveryone ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.06)]" : "text-ink/58 hover:text-ink/70"
              }`}
            >
              {runTeam.name} only
            </button>
            <button
              type="button"
              onClick={() => setShowEveryone(true)}
              aria-pressed={showEveryone}
              className={`h-7 flex-1 rounded-md px-2 text-[11.5px] font-semibold transition-colors ${
                showEveryone ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.06)]" : "text-ink/58 hover:text-ink/70"
              }`}
            >
              Everyone{elsewhere ? ` · ${elsewhere}` : ""}
            </button>
          </div>
        )}

        <div className="mb-2 flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5">
          <Search size={12} className="text-ink/30" />
          <input
            value={recipientQuery}
            onChange={(e) => setRecipientQuery(e.target.value)}
            placeholder="Find someone"
            aria-label="Find someone to add"
            className="w-full bg-transparent text-[12px] text-ink placeholder:text-ink/50 focus:outline-none"
          />
        </div>

        {available.length === 0 ? (
          <p className="rounded-lg border border-line bg-paper-soft px-3 py-4 text-[12.5px] leading-[1.6] text-ink/58">
            {recipientQuery
              ? "No one on this list matches that name."
              : runTeam && !showEveryone && elsewhere
                ? `Everyone on ${runTeam.name} is already in this run. Switch to Everyone to add someone from another team.`
                : "Everyone is already in this run."}{" "}
            {!recipientQuery && (
              <a href="#/app/people" className="font-semibold text-brand underline underline-offset-2">
                Add a new person
              </a>
            )}
          </p>
        ) : (
          <ul className="max-h-[300px] divide-y divide-line/60 overflow-y-auto rounded-lg border border-line">
            {available.map((p) => {
              const team = state.teams.find((t) => t.id === p.teamId);
              return (
                <li key={p.id} className="flex items-center gap-2.5 px-3 py-2.5">
                  <Avatar initials={p.initials} tint={p.tint} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-ink">{p.name}</p>
                    <p className="truncate text-[11px] text-ink/55">
                      {team ? `${team.name} · ` : ""}
                      {p.kind} · {p.basis}
                    </p>
                  </div>
                  <span className="hidden text-[11.5px] text-ink/55 sm:block">
                    {money(p.defaultAmount)} ADA
                  </span>
                  <Btn size="sm" onClick={() => addRecipient(run.id, p.id)}>
                    Add
                  </Btn>
                </li>
              );
            })}
          </ul>
        )}
      </Modal>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this run?"
        description={`${run.name} · ${lines.length} people · ${money(total)} ADA`}
        footer={
          <>
            <Btn size="sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Btn>
            <Btn
              size="sm"
              variant="danger"
              onClick={() => {
                deleteRun(run.id);
                navigate("/app/runs");
              }}
            >
              Delete run
            </Btn>
          </>
        }
      >
        <p className="text-[12.5px] leading-[1.6] text-ink/55">
          The run and its lines are removed for good. Nobody is paid and no approval is used.
          Settled runs can&apos;t be deleted — they&apos;re your payment record.
        </p>
      </Modal>

      <ApprovalDialog
        open={approving !== null}
        runName={run.name}
        totalAda={total}
        recipientCount={lines.length}
        signedCount={run.signatures.length}
        threshold={threshold}
        signer={approving}
        wallet={connected ? { name: connected.name, address: connected.address } : null}
        onClose={() => setApproving(null)}
        onConfirm={confirmApproval}
      />

      <PayDialog
        open={settling}
        onClose={() => setSettling(false)}
        title={`Settle ${run.name}`}
        description={`${lines.length} recipients · ${money(total)} ADA · ${transactionCount(lines.length)} ${transactionCount(lines.length) === 1 ? "transaction" : "transactions"}`}
        recipients={lines.map((line) => ({
          id: line.personId,
          name: line.person.name,
          address: line.person.wallet,
          ada: String(lineNet(line)),
        }))}
        runId={run.id}
        onSuccess={(result, batches) => {
          const settledBatches = batches.map((batch) => ({
            hash: batch.hash,
            fee: adaFromLovelace(batch.feeLovelace),
          }));
          const feeTotal = settledBatches.reduce((sum, batch) => sum + Number(batch.fee), 0);
          settleRun(run.id, {
            hash: result.submittedHash,
            block: 0,
            fee: String(Number(feeTotal.toFixed(6))),
            at: new Date().toISOString(),
            ...(settledBatches.length > 1 ? { batches: settledBatches } : {}),
          });
        }}
      />
    </div>
  );
}


/* ------------------------------------------------------------ inline edits */

function RunName({ value, onCommit }: { value: string; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  useEffect(() => setDraft(value), [value]);

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      setDraft(value);
      return;
    }
    if (draft.trim() !== value) onCommit(draft);
    else setDraft(value);
  };

  return (
    <span className="inline-grid min-w-[7ch] max-w-full">
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 truncate px-1 font-display text-[26px] leading-none font-semibold tracking-[-0.035em] md:text-[30px]"
      >
        {draft || "Untitled run"}
      </span>
      <input
        value={draft}
        aria-label="Run name"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
        className="col-start-1 row-start-1 w-full rounded-md border border-transparent bg-transparent px-1 font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink transition-colors hover:border-line focus:border-accent focus:bg-white focus:outline-none md:text-[30px]"
      />
    </span>
  );
}

function AmountCell({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const shown = draft ?? value.toFixed(2);

  return (
    <input
      inputMode="decimal"
      aria-label="Amount in ADA"
      value={shown}
      onFocus={(e) => {
        setDraft(value.toFixed(2));
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false;
          setDraft(null);
          return;
        }
        if (draft === null) return;
        const n = Number(draft.replace(/,/g, "").trim());
        if (Number.isFinite(n) && n >= 0) onCommit(Math.round(n * 100) / 100);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      className="h-7 w-[92px] rounded-md border border-transparent bg-transparent px-1.5 text-right text-[12px] font-medium tabular-nums text-ink transition-colors hover:border-line focus:border-accent focus:bg-white focus:outline-none"
    />
  );
}

function TextCell({
  value,
  placeholder,
  onCommit,
  className,
}: {
  value: string;
  placeholder: string;
  onCommit: (v: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  return (
    <input
      value={draft}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onCommit(draft.trim());
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={`h-6 rounded-md border border-transparent bg-transparent px-1.5 transition-colors placeholder:text-ink/25 hover:border-line focus:border-accent focus:bg-white focus:outline-none ${className ?? ""}`}
    />
  );
}

function AdjustBar({
  onAdjust,
  onUndo,
  count,
}: {
  onAdjust: (pct: number) => void;
  onUndo?: () => void;
  count: number;
}) {
  const [pct, setPct] = useState("10");
  const value = Number(pct);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line/70 bg-paper-soft/70 px-4 py-2">
      <span className="text-[11.5px] text-ink/58">Adjust all {count} lines</span>
      <label className="flex h-7 items-center gap-1 rounded-md border border-line bg-white px-1.5">
        <input
          value={pct}
          onChange={(e) => setPct(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="Adjustment percentage"
          className="w-9 bg-transparent text-right text-[11.5px] tabular-nums text-ink focus:outline-none"
        />
        <span className="text-[10.5px] text-ink/50">%</span>
      </label>
      <Btn size="sm" variant="ghost" disabled={!value} onClick={() => onAdjust(-value)}>
        Reduce
      </Btn>
      <Btn size="sm" variant="ghost" disabled={!value} onClick={() => onAdjust(value)}>
        Increase
      </Btn>
      <div className="ml-auto flex items-center gap-2">
        {onUndo && (
          <Btn size="sm" variant="quiet" onClick={onUndo}>
            Undo
          </Btn>
        )}
        <span className="hidden text-[10.5px] text-ink/30 sm:inline">
          Rounded to the cent
        </span>
      </div>
    </div>
  );
}


/* ------------------------------------------------------ bonus / deduction */

function adjustLabel(line: Line) {
  const adj = line.adjust;
  if (!adj) return "";
  const sign = adj.kind === "bonus" ? "+" : "−";
  return adj.mode === "pct"
    ? `${sign}${adj.value}%`
    : `${sign}${money(adj.value)} ADA`;
}

function AdjustNote({ line, net }: { line: Line; net: number }) {
  const delta = adjustmentDelta(line);
  const positive = delta >= 0;
  return (
    <span className="mt-0.5 flex flex-col items-end leading-tight">
      <span
        className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
          positive ? "text-brand" : "text-[#9a3b2f]"
        }`}
        title={line.adjust?.reason || undefined}
      >
        {positive ? <Gift size={9} /> : <MinusCircle size={9} />}
        {adjustLabel(line)}
        <span className="font-normal opacity-60">{money(Math.abs(delta))}</span>
      </span>
      <span className="text-[10px] font-medium tabular-nums text-ink/58">
        net {money(net)}
      </span>
    </span>
  );
}

function AdjustDialog({
  open,
  line,
  onClose,
  onSave,
}: {
  open: boolean;
  line?: Line & { person: { name: string } };
  onClose: () => void;
  onSave: (adjust: Adjustment | null) => void;
}) {
  const [kind, setKind] = useState<Adjustment["kind"]>("bonus");
  const [mode, setMode] = useState<Adjustment["mode"]>("pct");
  const [value, setValue] = useState("10");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!open) return;
    setKind(line?.adjust?.kind ?? "bonus");
    setMode(line?.adjust?.mode ?? "pct");
    setValue(line?.adjust ? String(line.adjust.value) : "10");
    setReason(line?.adjust?.reason ?? "");
  }, [open, line]);

  if (!line) return null;

  const numeric = Number(value);
  const preview =
    Number.isFinite(numeric) && numeric > 0
      ? Math.round(
          (kind === "bonus" ? 1 : -1) * (mode === "pct" ? (line.amount * numeric) / 100 : numeric) * 100,
        ) / 100
      : 0;
  const valid = Number.isFinite(numeric) && numeric > 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${line.person.name} — ${kind === "bonus" ? "bonus" : "deduction"}`}
      description={`Base pay ${money(line.amount)} ADA. Applies to this run only.`}
      footer={
        <>
          {line.adjust && (
            <Btn
              size="sm"
              variant="danger"
              className="mr-auto"
              onClick={() => onSave(null)}
            >
              Remove
            </Btn>
          )}
          <Btn size="sm" onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            size="sm"
            variant="primary"
            disabled={!valid}
            onClick={() =>
              onSave({
                kind,
                mode,
                value: numeric,
                reason: reason.trim(),
              })
            }
          >
            Save adjustment
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(["bonus", "deduction"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[12.5px] font-semibold capitalize transition-colors ${
                kind === k
                  ? "border-brand bg-mint/45 text-brand-deep"
                  : "border-line bg-white text-ink/55 hover:border-ink/20"
              }`}
            >
              {k === "bonus" ? <Gift size={13} /> : <MinusCircle size={13} />}
              {k}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-[1fr_120px] gap-2">
          <Select
            label="Amount as"
            value={mode}
            onChange={(v) => setMode(v as Adjustment["mode"])}
            options={[
              { value: "pct", label: "Percent of base pay" },
              { value: "ada", label: "Fixed ADA" },
            ]}
          />
          <Field
            label={mode === "pct" ? "Percent" : "ADA"}
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
          />
        </div>

        <Field
          label="Reason (optional)"
          placeholder={kind === "bonus" ? "Launch bonus" : "Equipment deduction"}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />

        <div className="rounded-lg border border-line bg-paper-soft px-3 py-2.5 text-[11.5px]">
          <div className="flex justify-between">
            <span className="text-ink/58">Base pay</span>
            <span className="tabular-nums text-ink/75">{money(line.amount)} ADA</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-ink/58">{kind === "bonus" ? "Bonus" : "Deduction"}</span>
            <span
              className={`tabular-nums ${preview >= 0 ? "text-brand" : "text-[#9a3b2f]"}`}
            >
              {preview >= 0 ? "+" : "−"}
              {money(Math.abs(preview))} ADA
            </span>
          </div>
          <div className="mt-1.5 flex justify-between border-t border-line/70 pt-1.5">
            <span className="font-medium text-ink/60">They receive</span>
            <span className="font-semibold tabular-nums text-ink">
              {money(Math.max(0, line.amount + preview))} ADA
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
