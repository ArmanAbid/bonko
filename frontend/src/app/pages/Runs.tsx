import { useMemo, useState } from "react";
import { ArrowUpRight, Check, FileUp, Filter, Plus, Search } from "lucide-react";
import { Btn, Empty, LinkBtn, Money, Panel, Status } from "../kit";
import { NewRunDialog } from "../NewRun";
import { CsvImportDialog } from "../CsvImport";
import { lineNet, money, shortDate, useApp } from "../store";
import type { RunStatus } from "../store";

function runTeams(run: { lines: { personId: string }[] }, state: { people: { id: string; teamId: string | null }[]; teams: { id: string; name: string }[] }) {
  const ids = new Set(
    run.lines
      .map((l) => state.people.find((p) => p.id === l.personId)?.teamId)
      .filter((id): id is string => Boolean(id)),
  );
  return state.teams.filter((t) => ids.has(t.id));
}

const filters: { key: "all" | RunStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "review", label: "In review" },
  { key: "approved", label: "Approved" },
  { key: "settled", label: "Settled" },
];

export function Runs() {
  const { state } = useApp();
  const [filter, setFilter] = useState<"all" | RunStatus>("all");
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [newRun, setNewRun] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.runs.filter(
      (r) =>
        (filter === "all" || r.status === filter) &&
        (!q || r.name.toLowerCase().includes(q) || r.period.toLowerCase().includes(q)),
    );
  }, [state.runs, filter, query]);

  const open = state.runs.filter((r) => r.status !== "settled");
  const openTotal = open.reduce((s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Payment runs
          </h1>
          <p className="mt-1.5 text-[12.5px] text-ink/58">
            {open.length} open · {money(openTotal)} ADA committed
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn size="sm" icon={<FileUp size={12} />} onClick={() => setImporting(true)}>
            Import CSV
          </Btn>
          <Btn
            variant="primary"
            size="sm"
            icon={<Plus size={13} strokeWidth={2.4} />}
            onClick={() => setNewRun(true)}
          >
            New run
          </Btn>
        </div>
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/80 px-3 py-2.5">
          <div className="flex items-center gap-1">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`h-7 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                  filter === f.key
                    ? "bg-brand text-white"
                    : "text-ink/55 hover:bg-ink/[0.05] hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5">
            <Search size={13} className="text-ink/30" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter runs"
              aria-label="Filter runs"
              className="w-[120px] bg-transparent text-[12px] text-ink placeholder:text-ink/50 focus:outline-none"
            />
          </div>
        </div>

        {rows.length === 0 ? (
          state.runs.length === 0 ? (
            <Empty
              title="No payment runs yet"
              body={
                state.people.filter((p) => !p.archived).length === 0
                  ? "Add the people you pay, then a run is one review — everyone at their default pay."
                  : "A run collects everyone you pay into one review, then sends the payments on Cardano."
              }
              action={
                state.people.filter((p) => !p.archived).length === 0 ? (
                  <LinkBtn href="#/app/people" size="sm" variant="primary" icon={<Plus size={12} />}>
                    Add people
                  </LinkBtn>
                ) : (
                  <Btn size="sm" variant="primary" onClick={() => setNewRun(true)}>
                    <Plus size={12} /> Create the first run
                  </Btn>
                )
              }
            />
          ) : (
            <Empty
              title="No runs match"
              body="Try another status or clear the filter to see every cycle."
              action={
                <Btn size="sm" onClick={() => { setFilter("all"); setQuery(""); }}>
                  <Filter size={12} /> Clear filters
                </Btn>
              }
            />
          )
        ) : (
          <>
          <ul className="divide-y divide-line/60 md:hidden">
            {rows.map((run) => {
              const total = run.lines.reduce((s, l) => s + lineNet(l), 0);
              const teams = runTeams(run, state);
              return (
                <li key={run.id}>
                  <a
                    href={`#/app/runs/${run.id}`}
                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-paper-deep/30"
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-paper-soft text-ink/55">
                      {run.status === "settled" ? (
                        <Check size={13} />
                      ) : (
                        <span className="size-1.5 rounded-full bg-ink/25" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-ink">
                          {run.name}
                        </span>
                        <Status status={run.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-ink/58">
                        {run.period}
                        {teams.length > 0 ? ` · ${teams.slice(0, 2).map((t) => t.name).join(", ")}` : ""}
                      </span>
                      <span className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-ink/55">
                          {run.lines.length} {run.lines.length === 1 ? "recipient" : "recipients"} ·{" "}
                          {shortDate(run.createdAt)}
                        </span>
                        <span className="text-[12.5px] font-medium text-ink">
                          <Money value={total} />
                        </span>
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/80 text-[11px] text-ink/55">
                  <th className="px-4 py-2.5 font-medium">Run</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 text-right font-medium">Recipients</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-3 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((run) => {
                  const total = run.lines.reduce((s, l) => s + lineNet(l), 0);
                  return (
                    <tr
                      key={run.id}
                      className="group border-b border-line/60 last:border-0 hover:bg-paper-deep/40"
                    >
                      <td className="px-4 py-3">
                        <a href={`#/app/runs/${run.id}`} className="flex items-center gap-2.5">
                          <span className="flex size-7 items-center justify-center rounded-md border border-line bg-paper-soft text-ink/55">
                            {run.status === "settled" ? <Check size={13} /> : <span className="size-1.5 rounded-full bg-ink/25" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[12.5px] font-semibold text-ink">
                              {run.name}
                            </span>
                            <span className="block truncate text-[11px] text-ink/55">
                              {run.period}
                              {runTeams(run, state).length > 0 && (
                                <span className="text-ink/30">
                                  {" · "}
                                  {runTeams(run, state)
                                    .map((t) => t.name)
                                    .slice(0, 2)
                                    .join(", ")}
                                  {runTeams(run, state).length > 2
                                    ? ` +${runTeams(run, state).length - 2}`
                                    : ""}
                                </span>
                              )}
                            </span>
                          </span>
                        </a>
                      </td>
                      <td className="px-3 py-3">
                        <Status status={run.status} />
                      </td>
                      <td className="px-3 py-3 text-right text-[12px] text-ink/60">
                        {run.lines.length}
                      </td>
                      <td className="px-3 py-3 text-right text-[12.5px] font-medium text-ink">
                        <Money value={total} />
                      </td>
                      <td className="px-3 py-3 text-[12px] text-ink/58">
                        {shortDate(run.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <LinkBtn href={`#/app/runs/${run.id}`} variant="quiet" size="sm">
                          Open <ArrowUpRight size={12} />
                        </LinkBtn>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>

      <NewRunDialog open={newRun} onClose={() => setNewRun(false)} />
      <CsvImportDialog open={importing} onClose={() => setImporting(false)} />

      <div className="flex items-start gap-2 rounded-xl border border-line bg-paper-deep/40 px-4 py-3">
        <span className="mt-0.5 text-[11px] text-ink/50">i</span>
        <p className="text-[11.5px] leading-[1.5] text-ink/58">
          Runs are ordered by recency. A settled run keeps its Cardano receipt; a draft can be edited
          freely until it is submitted for checks.
        </p>
      </div>
    </div>
  );
}
