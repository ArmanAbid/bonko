import { ArrowRight, ArrowUpRight, CalendarClock, Check, Clock, Plus, UsersRound, Wallet, Zap } from "lucide-react";
import { Avatar } from "../../components/ui";
import type { ReactNode } from "react";
import { Btn, LinkBtn, Money, Panel, PanelHead, Status } from "../kit";
import { NewRunDialog } from "../NewRun";
import { useState } from "react";
import { lineNet, money, shortDate, todayDate, useApp } from "../store";
import { useChain, useSpendable } from "../chain";
import { monthlySpend, teamStats, totals } from "../analytics";

const steps = ["Prepare", "Check", "Authorize", "Settle"];

const compact = (n: number) =>
  n >= 10000 ? `${Math.round(n / 100) / 10}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));

function Stat({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <Panel className="px-4 py-3.5">
      <p className="text-[11.5px] text-ink/58">{label}</p>
      <p className="font-serif mt-1 text-[26px] leading-none tracking-[-0.02em] text-ink tabular-nums">
        {value}
      </p>
      <p className="mt-1.5 text-[11px] text-ink/50">{note}</p>
    </Panel>
  );
}

export function Home() {
  const { state } = useApp();
  const { wallet: connected } = useChain();
  const [newRun, setNewRun] = useState(false);
  const spend = useSpendable(state.wallet.address ? state.wallet.balance : null);
  // null means "we could not read it", which is not the same as zero.
  const balance = spend.value;
  const fundingAddress = connected?.address ?? state.wallet.address;
  const openRun = state.runs.find((r) => r.status !== "settled") ?? state.runs[0];

  const company = totals(state);
  const months = monthlySpend(state, 6);
  const chartMax = Math.max(...months.map((m) => m.settled + m.committed), 1);
  const chartTotal = months.reduce((s, m) => s + m.settled + m.committed, 0);
  const teams = teamStats(state);
  const committedTotal = teams.reduce((s, t) => s + t.committed, 0);
  const settledTotal = teams.reduce((s, t) => s + t.settled, 0);
  const byCommitted = committedTotal > 0;
  const shareBase = byCommitted ? committedTotal : settledTotal;
  const rankedTeams = [...teams].sort((a, b) => (byCommitted ? b.committed - a.committed : b.settled - a.settled));

  const greeting = todayDate().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  if (!openRun) {
    return (
      <div className="space-y-4">
        <div>
          <p className="text-[12.5px] text-ink/58">{greeting}</p>
          <h1 className="font-display mt-1 text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Good morning, {state.session?.name.split(" ")[0] ?? "there"}
          </h1>
        </div>

        <Panel className="overflow-hidden">
          <div className="relative border-b border-line/70 bg-mint/25 px-5 py-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.5]"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 88% 10%, rgba(29,125,89,0.14), transparent 55%)",
              }}
            />
            <p className="relative text-[11.5px] font-medium text-brand/70">
              {state.workspace?.name ?? "Your workspace"} is ready
            </p>
            <h2 className="font-display relative mt-1.5 max-w-[420px] text-[26px] leading-[1.08] font-semibold tracking-[-0.03em] text-ink">
              Add your first people, then run payroll once.
            </h2>
            <p className="relative mt-2 max-w-[460px] text-[12.5px] leading-[1.6] text-ink/50">
              Bonko keeps the default pay on each person, so a run is a review — not a rebuild.
            </p>
            <div className="relative mt-4 flex flex-wrap gap-2">
              <LinkBtn href="#/app/people" variant="primary" size="sm" icon={<Plus size={12} />}>
                Add people
              </LinkBtn>
              <Btn size="sm" onClick={() => setNewRun(true)}>
                Create a run
              </Btn>
            </div>
          </div>
          <div className="grid gap-px bg-line/70 sm:grid-cols-3">
            {[
              {
                title: "1. People",
                body: "Name, wallet and default pay. Contractors and contributors work the same way.",
                href: "#/app/people",
                cta: "Go to People",
                icon: <UsersRound size={14} />,
              },
              {
                title: "2. A team",
                body: "Group people so a run can cover one part of the company at a time.",
                href: "#/app/teams",
                cta: "Go to Teams",
                icon: <UsersRound size={14} />,
              },
              {
                title: "3. A schedule",
                body: "Monthly payroll drafts itself. You still approve every payment.",
                href: "#/app/schedules",
                cta: "Go to Schedules",
                icon: <CalendarClock size={14} />,
              },
            ].map((step) => (
              <div key={step.title} className="bg-white p-4">
                <span className="flex size-7 items-center justify-center rounded-lg bg-paper-deep/70 text-ink/58">
                  {step.icon}
                </span>
                <p className="mt-2.5 text-[12.5px] font-semibold text-ink">{step.title}</p>
                <p className="mt-1 text-[11.5px] leading-[1.55] text-ink/58">{step.body}</p>
                <LinkBtn href={step.href} variant="quiet" size="sm" className="mt-2 px-0">
                  {step.cta} <ArrowUpRight size={10} />
                </LinkBtn>
              </div>
            ))}
          </div>
        </Panel>

        <div className="grid gap-3 sm:grid-cols-2">
          <Panel className="px-4 py-3.5">
            <p className="text-[11.5px] text-ink/58">Funding wallet</p>
            <p className="font-serif mt-1 text-[24px] leading-none tracking-[-0.02em] text-ink tabular-nums">
              {balance === null ? <span className="text-ink/35">—</span> : <Money value={balance} />}
            </p>
            <p className="mt-1.5 text-[11px] text-ink/50">
              {!connected
                ? "Connect a wallet in Wallets before settling a run."
                : balance === null
                  ? "Could not read the connected wallet — open Wallets to see why."
                  : "Read from the connected wallet."}
            </p>
          </Panel>
          <Panel className="px-4 py-3.5">
            <p className="text-[11.5px] text-ink/58">Approvals</p>
            <p className="font-serif mt-1 text-[24px] leading-none tracking-[-0.02em] text-ink">
              {state.wallet.policy.signers.length <= 1
                ? "Single key"
                : `${state.wallet.policy.threshold} of ${state.wallet.policy.signers.length}`}
            </p>
            <p className="mt-1.5 text-[11px] text-ink/50">
              {state.wallet.policy.signers.length <= 1
                ? "One wallet signs. Add approvers in Settings."
                : "Approvals needed before money moves. Change it in Settings."}
            </p>
          </Panel>
        </div>

        <NewRunDialog open={newRun} onClose={() => setNewRun(false)} />
      </div>
    );
  }

  const total = openRun.lines.reduce((s, l) => s + lineNet(l), 0);
  const waiting = openRun.status === "review" || openRun.status === "approved";
  const stage = { draft: 0, review: 1, approved: 2, settled: 3 }[openRun.status];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12.5px] text-ink/58">{greeting}</p>
          <h1 className="font-display mt-1 text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Good morning{state.session?.name ? `, ${state.session.name.split(" ")[0]}` : ""}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkBtn href="#/app/pay" variant="ghost" size="sm" icon={<Zap size={13} strokeWidth={2.2} />}>
            Quick pay
          </LinkBtn>
          <LinkBtn href={`#/app/runs/${openRun.id}`} variant="primary" size="sm">
            {openRun.status === "draft" ? "Review" : "Open"} {openRun.period.split(" ")[0]}
            <ArrowRight size={13} />
          </LinkBtn>
        </div>
      </div>

      {/* company totals */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Committed"
          value={<Money value={company.committed} />}
          note={`${company.openRuns} open ${company.openRuns === 1 ? "run" : "runs"} not yet settled`}
        />
        <Stat
          label="Paid this year"
          value={<Money value={company.paidYear} />}
          note={`${company.settledRuns} cycles + ${company.soloCount} one-offs`}
        />
        <Stat
          label="People paid"
          value={String(company.peoplePaid)}
          note={`across ${state.teams.filter((t) => state.people.some((p) => p.teamId === t.id)).length} teams`}
        />
        <Stat
          label="Average batch"
          value={<Money value={company.avgBatch} />}
          note={`${company.settledRuns} settled cycles · ${money(company.fees)} ADA fees`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        {/* next run */}
        <Panel className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/80 px-4 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[13px] font-semibold text-ink">{openRun.name}</h2>
                <Status status={openRun.status} />
              </div>
              <p className="mt-0.5 text-[11.5px] text-ink/58">
                {openRun.lines.length} recipients · {state.teams.filter((t) => openRun.lines.some((l) => state.people.find((p) => p.id === l.personId)?.teamId === t.id)).length} teams · created {shortDate(openRun.createdAt)}
              </p>
            </div>
            <LinkBtn href={`#/app/runs/${openRun.id}`} size="sm">
              Continue
            </LinkBtn>
          </div>

          <div className="px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11.5px] text-ink/58">Batch total</p>
                <p className="font-serif mt-1 text-[36px] leading-none tracking-[-0.02em] text-ink sm:text-[40px]">
                  <Money value={total} />
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11.5px] text-ink/58">Funded from</p>
                <p className="mt-1 font-mono text-[10.5px] text-ink/50">
                  {fundingAddress.slice(0, 10)}…{fundingAddress.slice(-4)}
                </p>
                <p className="mt-0.5 text-[11.5px] font-medium text-brand">
                  {balance === null ? "balance unavailable" : `${money(balance)} ADA available`}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {steps.map((s, i) => (
                  <span
                    key={s}
                    className={`h-[3px] flex-1 rounded-full ${i <= stage ? "bg-brand" : "bg-ink/10"}`}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between">
                {steps.map((s, i) => (
                  <span
                    key={s}
                    className={`text-[11px] ${i === stage ? "font-semibold text-ink" : "text-ink/50"}`}
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <LinkBtn href={`#/app/runs/${openRun.id}`} variant="primary" size="sm">
                {openRun.status === "draft"
                  ? "Review and submit"
                  : openRun.status === "review"
                    ? "Go to approvals"
                    : openRun.status === "approved"
                      ? "Finish the run"
                      : "View receipt"}
              </LinkBtn>
              <span className="text-[11.5px] text-ink/55">
                {waiting
                  ? `${state.wallet.policy.threshold - openRun.signatures.length} of ${state.wallet.policy.threshold} approvals still needed`
                  : "Checks run automatically as you edit"}
              </span>
            </div>
          </div>
        </Panel>

        {/* funding */}
        <Panel className="flex flex-col justify-between overflow-hidden bg-brand text-white">
          <div className="px-5 pt-5">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] text-white/55">Funding wallet</p>
              <Wallet size={15} className="text-white/40" />
            </div>
            <p className="font-serif mt-2 text-[34px] leading-none tracking-[-0.02em]">
              {balance === null ? <span className="text-white/35">—</span> : <Money value={balance} />}
            </p>
            <p className="mt-1.5 font-mono text-[10.5px] text-white/40">
              {fundingAddress.slice(0, 12)}…{fundingAddress.slice(-6)}
            </p>

            <div className="mt-5">
              <div className="flex items-baseline justify-between text-[11px]">
                <span className="text-white/45">Committed</span>
                <span className="text-white/70">{money(company.committed)} ADA</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-mint"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((company.committed / Math.max(1, balance ?? 0)) * 100),
                    )}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-mint/80">
                {balance === null ? (
                  "Wallet balance could not be read"
                ) : balance >= company.committed ? (
                  <>
                    <Check size={10} strokeWidth={3} /> covers every open run
                  </>
                ) : (
                  `${money(company.committed - balance)} ADA short of every open run`
                )}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 divide-x divide-white/12 border-t border-white/12">
            {[
              ["Open runs", String(company.openRuns)],
              ["Settled", String(company.settledRuns)],
            ].map(([label, value]) => (
              <div key={label} className="px-5 py-3">
                <p className="text-[10.5px] text-white/40">{label}</p>
                <p className="mt-0.5 text-[15px] font-semibold">{value}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        {/* spend */}
        <Panel className="overflow-hidden">
          <PanelHead
            title="Spend by month"
            meta={`Last six cycles · ${money(chartTotal)} ADA`}
            action={
              <div className="flex items-center gap-3 text-[10.5px] text-ink/55">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-brand" /> Settled
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-mint" /> Committed
                </span>
              </div>
            }
          />
          <div className="px-4 pt-5 pb-4 sm:px-5">
            <div className="flex items-end gap-2 sm:gap-3">
              {months.map((m) => {
                const sum = m.settled + m.committed;
                const height = sum > 0 ? Math.max((sum / chartMax) * 100, 6) : 0;
                return (
                  <div
                    key={m.key}
                    className="flex min-w-0 flex-1 flex-col items-center gap-2"
                    title={`${m.label}: ${money(sum)} ADA (${money(m.settled)} settled, ${money(m.committed)} committed)`}
                    aria-label={`${m.label}: ${money(sum)} ADA`}
                  >
                    <div className="flex h-[126px] w-full flex-col justify-end">
                      {sum > 0 ? (
                        <div
                          className="flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] transition-opacity hover:opacity-85"
                          style={{ height: `${height}%` }}
                        >
                          {m.committed > 0 && (
                            <div className="w-full bg-mint" style={{ flexGrow: m.committed }} />
                          )}
                          {m.settled > 0 && (
                            <div className="w-full bg-brand" style={{ flexGrow: m.settled }} />
                          )}
                        </div>
                      ) : (
                        <div className="h-[3px] w-full rounded-full bg-ink/[0.08]" />
                      )}
                    </div>
                    <div className="text-center">
                      <span className="block text-[10.5px] font-medium text-ink/58">{m.label}</span>
                      <span className="mt-0.5 hidden text-[10px] text-ink/25 sm:block">
                        {compact(sum)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-[11.5px]">
              <span className="text-ink/58">
                {months.at(-1)?.committed
                  ? `${money(months.at(-1)!.committed)} ADA still to settle this cycle`
                  : "No commitments left this cycle"}
              </span>
              <LinkBtn href="#/app/runs" variant="quiet" size="sm">
                All runs <ArrowUpRight size={12} />
              </LinkBtn>
            </div>
          </div>
        </Panel>

        {/* by team */}
        <Panel className="overflow-hidden">
          <PanelHead
            title="By team"
            meta={byCommitted ? "Committed across open runs" : "Settled spend"}
            action={
              <LinkBtn href="#/app/teams" variant="quiet" size="sm">
                Manage <ArrowUpRight size={12} />
              </LinkBtn>
            }
          />
          <ul className="divide-y divide-line/60">
            {rankedTeams.map(({ team, members, committed, settled: paid }) => {
              const value = byCommitted ? committed : paid;
              const pct = shareBase ? Math.round((value / shareBase) * 100) : 0;
              return (
                <li key={team.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: team.tint }}
                      />
                      <span className="truncate text-[12.5px] font-medium text-ink">{team.name}</span>
                      <span className="shrink-0 text-[10.5px] text-ink/30">{members.length}</span>
                    </span>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-ink/70">
                      {money(value)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink/[0.06]">
                      <div
                        className="h-full rounded-full bg-brand/70"
                        style={{ width: `${Math.max(value > 0 ? 4 : 0, pct)}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-[10px] tabular-nums text-ink/50">{pct}%</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <Panel>
          <PanelHead
            title="Recent runs"
            meta="Last four cycles"
            action={
              <LinkBtn href="#/app/runs" variant="quiet" size="sm">
                All runs <ArrowUpRight size={12} />
              </LinkBtn>
            }
          />
          <ul className="divide-y divide-line/70">
            {state.runs.slice(0, 4).map((run) => {
              const runTotal = run.lines.reduce((s, l) => s + lineNet(l), 0);
              return (
                <li key={run.id}>
                  <a
                    href={`#/app/runs/${run.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-paper-deep/40"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-paper-soft text-ink/55">
                      {run.status === "settled" ? <Check size={14} /> : <Clock size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-ink">
                        {run.name}
                      </span>
                      <span className="block text-[11px] text-ink/55">
                        {run.period} · {run.lines.length} people
                      </span>
                    </span>
                    <span className="hidden sm:block">
                      <Status status={run.status} />
                    </span>
                    <span className="w-[110px] text-right text-[12px] font-medium text-ink/80">
                      <Money value={runTotal} />
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="space-y-4">
          <Panel>
            <PanelHead title="Waiting on you" meta="Approvals and fixes" />
            <div className="p-4">
              {openRun.status === "draft" ? (
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-[#b8862b]/12 text-[#8a6420]">
                    <Clock size={11} />
                  </span>
                  <div>
                    <p className="text-[12.5px] font-medium text-ink">Submit {openRun.name.toLowerCase()}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink/58">
                      Checks are passing. Submit it and{" "}
                      {state.wallet.policy.threshold === 1
                        ? "one approval"
                        : `${state.wallet.policy.threshold} approvals`}{" "}
                      unlock.
                    </p>
                  </div>
                </div>
              ) : openRun.status === "settled" ? (
                <p className="text-[12.5px] text-ink/50">Nothing waiting. Every cycle is closed.</p>
              ) : (
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-mint text-brand">
                    <Check size={11} strokeWidth={3} />
                  </span>
                  <div>
                    <p className="text-[12.5px] font-medium text-ink">
                      {openRun.status === "approved" ? "Settle the run" : "Approvals needed"}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-ink/58">
                      {openRun.status === "approved"
                        ? "Approvals are in. Settle once to pay everyone."
                        : `${state.wallet.policy.threshold - openRun.signatures.length} of ${state.wallet.policy.threshold} approvals still missing.`}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line/70 pt-3">
                {state.people.slice(0, 5).map((p) => (
                  <Avatar key={p.id} initials={p.initials} tint={p.tint} size={24} />
                ))}
                <span className="flex size-6 items-center justify-center rounded-full border border-dashed border-line text-[10px] text-ink/50">
                  +{Math.max(0, state.people.length - 5)}
                </span>
              </div>
            </div>
          </Panel>

          <Panel className="p-4">
            <p className="text-[12.5px] font-semibold text-ink">Paying someone once?</p>
            <p className="mt-1 text-[11.5px] leading-[1.5] text-ink/58">
              Send a single transfer to any Cardano wallet — no run, no approval round.
            </p>
            <LinkBtn href="#/app/pay" size="sm" className="mt-3" icon={<Zap size={12} />}>
              Quick pay
            </LinkBtn>
          </Panel>
        </div>
      </div>

      <p className="pt-1 text-[11.5px] text-ink/50">
        Preprod workspace — runs are prepared here, then signed by your Cardano wallet.
      </p>
    </div>
  );
}
