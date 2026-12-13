import { TODAY, lineNet, type State, type Team, type Person } from "./store";

export const monthKey = (iso: string) => iso.slice(0, 7);

const monthLabel = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleString("en-US", { month: "short" });

const shiftMonth = (date: Date, delta: number) =>
  new Date(date.getFullYear(), date.getMonth() + delta, 1, 12);

export type MonthPoint = {
  key: string;
  label: string;
  settled: number;
  committed: number;
};

/** Last `count` months, ending with the demo month. */
export function monthlySpend(state: State, count = 6): MonthPoint[] {
  const end = new Date(`${TODAY}T12:00:00`);
  const points: MonthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = shiftMonth(end, -i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    points.push({ key, label: monthLabel(key), settled: 0, committed: 0 });
  }
  const index = new Map(points.map((p) => [p.key, p]));

  for (const run of state.runs) {
    const point = index.get(monthKey(run.createdAt));
    if (!point) continue;
    const total = run.lines.reduce((s, l) => s + lineNet(l), 0);
    if (run.status === "settled") point.settled += total;
    else point.committed += total;
  }
  for (const payment of state.solo) {
    const point = index.get(monthKey(payment.at));
    if (point) point.settled += payment.amount;
  }
  return points;
}

export type Totals = {
  committed: number;
  paidYear: number;
  paidAll: number;
  peoplePaid: number;
  avgBatch: number;
  openRuns: number;
  settledRuns: number;
  fees: number;
  soloTotal: number;
  soloCount: number;
};

export function totals(state: State): Totals {
  const settled = state.runs.filter((r) => r.status === "settled");
  const open = state.runs.filter((r) => r.status !== "settled");
  const paidRuns = settled.reduce(
    (s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0),
    0,
  );
  const soloTotal = state.solo.reduce((s, p) => s + p.amount, 0);
  const paidAll = paidRuns + soloTotal;
  const year = TODAY.slice(0, 4);
  const paidYear =
    settled
      .filter((r) => r.createdAt.startsWith(year))
      .reduce((s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0), 0) +
    state.solo.filter((p) => p.at.startsWith(year)).reduce((s, p) => s + p.amount, 0);
  const people = new Set<string>();
  settled.forEach((r) => r.lines.forEach((l) => people.add(l.personId)));
  const fees = [...settled, ...state.solo].reduce(
    (s, x) => s + (x.tx ? Number(x.tx.fee) : 0),
    0,
  );

  return {
    committed: open.reduce((s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0), 0),
    paidYear,
    paidAll,
    peoplePaid: people.size,
    avgBatch: settled.length ? paidRuns / settled.length : 0,
    openRuns: open.length,
    settledRuns: settled.length,
    fees,
    soloTotal,
    soloCount: state.solo.length,
  };
}

export type TeamStat = {
  team: Team;
  members: Person[];
  settled: number;
  committed: number;
};

export function teamStats(state: State): TeamStat[] {
  return state.teams.map((team) => {
    const members = state.people.filter((p) => p.teamId === team.id && !p.archived);
    // Archived people still count toward history, just not toward headcount.
    const ids = new Set(state.people.filter((p) => p.teamId === team.id).map((m) => m.id));
    let settled = 0;
    let committed = 0;
    for (const run of state.runs) {
      for (const line of run.lines) {
        if (!ids.has(line.personId)) continue;
        if (run.status === "settled") settled += lineNet(line);
        else committed += lineNet(line);
      }
    }
    return { team, members, settled: Math.round(settled * 100) / 100, committed: Math.round(committed * 100) / 100 };
  });
}

export function topPaid(state: State, limit = 5) {
  const paid = new Map<string, number>();
  for (const run of state.runs) {
    if (run.status !== "settled") continue;
    for (const line of run.lines) {
      paid.set(line.personId, (paid.get(line.personId) ?? 0) + lineNet(line));
    }
  }
  return state.people
    .filter((person) => !person.archived)
    .map((person) => ({ person, total: paid.get(person.id) ?? 0 }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

export type Notice = {
  id: string;
  title: string;
  body: string;
  href: string;
  tone: "action" | "warn" | "ok";
};

/** Everything in the workspace that actually needs a human, newest first. */
export function notices(state: State): Notice[] {
  const out: Notice[] = [];
  const total = (run: { lines: { amount: number; adjust?: { kind: string; mode: string; value: number } }[] }) =>
    run.lines.reduce((s, l) => {
      const a = l.adjust;
      const delta = !a ? 0 : (a.kind === "bonus" ? 1 : -1) * (a.mode === "pct" ? (l.amount * a.value) / 100 : a.value);
      return s + l.amount + delta;
    }, 0);

  for (const run of state.runs) {
    if (run.status === "review") {
      const missing = state.wallet.policy.threshold - run.signatures.length;
      out.push({
        id: `sign-${run.id}-${run.signatures.length}`,
        title: `${run.name} needs ${missing} more ${missing === 1 ? "signature" : "signatures"}`,
        body: `${run.lines.length} people · waiting on approvals`,
        href: `/app/runs/${run.id}`,
        tone: "action",
      });
    } else if (run.status === "approved") {
      out.push({
        id: `settle-${run.id}`,
        title: `${run.name} is ready to settle`,
        body: `${total(run).toLocaleString("en-US")} ADA approved`,
        href: `/app/runs/${run.id}`,
        tone: "ok",
      });
    } else if (run.status === "draft") {
      if (run.lines.length > 0) {
        // Only call a draft ready when its checks would actually pass.
        const paid = new Set(
          run.lines.map((l) => state.people.find((p) => p.id === l.personId)?.wallet),
        );
        const uniqueWallets = paid.size === run.lines.length;
        const validWallets = [...paid].every((w) => typeof w === "string" && /^addr1[0-9a-z]{8,}$/.test(w));
        const positive = run.lines.every((l) => lineNet(l) > 0);
        const clean = uniqueWallets && validWallets && positive;
        if (clean && total(run) <= state.wallet.balance) {
          out.push({
            id: `draft-${run.id}`,
            title: `${run.name} is ready to submit`,
            body: `${run.lines.length} people · ${total(run).toLocaleString("en-US")} ADA`,
            href: `/app/runs/${run.id}`,
            tone: "action",
          });
        } else if (!clean) {
          out.push({
            id: `fix-${run.id}`,
            title: `${run.name} has checks to clear`,
            body: "Amounts and wallets need a look before it can be submitted",
            href: `/app/runs/${run.id}`,
            tone: "warn",
          });
        }
      }
      if (run.lines.length === 0) {
        out.push({
          id: `empty-${run.id}`,
          title: `${run.name} has no recipients`,
          body: "Add people before it can be submitted",
          href: `/app/runs/${run.id}`,
          tone: "warn",
        });
      } else if (total(run) > state.wallet.balance) {
        out.push({
          id: `funds-${run.id}`,
          title: `${run.name} is not fully funded`,
          body: `Needs ${total(run).toLocaleString("en-US")} ADA, wallet holds ${state.wallet.balance.toLocaleString("en-US")}`,
          href: `/app/runs/${run.id}`,
          tone: "warn",
        });
      }
    }
  }

  return out.slice(0, 6);
}
