/**
 * The workspace model the backend persists.
 *
 * These are the same shapes the React app already uses (`frontend/src/app/
 * store.tsx`): people, teams, runs, one-off payments, a funding wallet and
 * recurring schedules. The backend is the persistent home for them, so the app
 * can open on another machine and the settlement endpoint can resolve a run
 * into real recipient addresses without trusting the browser.
 *
 * Money in this model is ADA as a JS number (2 decimal places), exactly as the
 * UI stores it. Everything that reaches the chain is converted to integer
 * lovelace at the boundary (`adaToLovelace`) and never through a float.
 */

export type Kind = "Employee" | "Contractor" | "Contributor";
export type RunStatus = "draft" | "review" | "approved" | "settled";
export type Cadence = "weekly" | "biweekly" | "monthly";

export type Team = {
  id: string;
  name: string;
  tint: string;
};

export type Person = {
  id: string;
  name: string;
  initials: string;
  role: string;
  kind: Kind;
  basis: string;
  wallet: string;
  tint: string;
  defaultAmount: number;
  teamId: string | null;
  archived?: boolean;
};

export type Adjustment = {
  kind: "bonus" | "deduction";
  mode: "pct" | "ada";
  value: number;
  reason: string;
};

export type Line = {
  personId: string;
  amount: number;
  basis: string;
  note?: string;
  adjust?: Adjustment;
};

export type Signer = {
  id: string;
  name: string;
  role: string;
  initials: string;
  tint: string;
};

export type Tx = {
  hash: string;
  block: number;
  fee: string;
  at: string;
};

export type RunScope = {
  kind: "company" | "team" | "blank";
  teamId?: string;
};

export type Run = {
  id: string;
  name: string;
  period: string;
  createdAt: string;
  status: RunStatus;
  lines: Line[];
  signatures: { signerId: string; at: string }[];
  tx?: Tx;
  scope?: RunScope;
};

export type SoloPayment = {
  id: string;
  name: string;
  wallet: string;
  amount: number;
  memo: string;
  at: string;
  tx: Tx;
};

export type LedgerEntry = {
  id: string;
  kind: "deposit" | "withdrawal";
  amount: number;
  at: string;
  note?: string;
};

export type Wallet = {
  address: string;
  balance: number;
  policy: { threshold: number; signers: Signer[] };
  activity?: LedgerEntry[];
};

export type Session = {
  email: string;
  name: string;
  at: string;
};

export type Workspace = {
  name: string;
  setupComplete: boolean;
  createdAt: string;
};

export type Schedule = {
  id: string;
  name: string;
  scope: RunScope;
  cadence: Cadence;
  nextDate: string;
  active: boolean;
  createdAt: string;
  lastRunAt?: string;
};

export type State = {
  people: Person[];
  teams: Team[];
  runs: Run[];
  solo: SoloPayment[];
  wallet: Wallet;
  session?: Session | null;
  accounts?: Record<string, string>;
  workspace?: Workspace;
  schedules?: Schedule[];
};

/** A workspace with no data, matching the app's "fresh company" mode. */
export function emptyState(now = new Date().toISOString()): State {
  return {
    people: [],
    teams: [],
    runs: [],
    solo: [],
    wallet: {
      address: "",
      balance: 0,
      policy: { threshold: 1, signers: [] },
      activity: [],
    },
    session: null,
    accounts: {},
    workspace: {
      name: "My workspace",
      setupComplete: false,
      createdAt: now.slice(0, 10),
    },
    schedules: [],
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The signed ADA delta a bonus or deduction applies to a line. */
export function adjustmentDelta(line: Line): number {
  const adj = line.adjust;
  if (!adj || !(adj.value > 0)) return 0;
  const raw = adj.mode === "pct" ? (line.amount * adj.value) / 100 : adj.value;
  const signed = adj.kind === "bonus" ? raw : -raw;
  return round2(signed);
}

/** What the person actually receives for this line. */
export function lineNet(line: Line): number {
  return Math.max(0, round2(line.amount + adjustmentDelta(line)));
}

/** The sum of a run's net lines. */
export function runTotal(run: Run): number {
  return round2(run.lines.reduce((sum, line) => sum + lineNet(line), 0));
}

/** ADA as a decimal string with at most 6 places, for the chain boundary. */
export function adaString(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  return amount
    .toFixed(6)
    .replace(/\.?0+$/, "");
}

/** A recipient the run pays, resolved through the people directory. */
export type ResolvedRecipient = {
  id: string;
  name: string;
  address: string;
  ada: string;
};

/**
 * Turn a stored run into the recipients a payment build needs. Throws on a line
 * whose person is missing: silently paying fewer people would be worse than a
 * 409 the operator can act on.
 */
export function recipientsFromRun(state: State, runId: string): ResolvedRecipient[] {
  const run = state.runs.find((candidate) => candidate.id === runId);
  if (!run) throw new Error(`Run "${runId}" does not exist`);
  const people = new Map(state.people.map((person) => [person.id, person]));
  return run.lines.map((line) => {
    const person = people.get(line.personId);
    if (!person) {
      throw new Error(`Run "${run.name}" refers to a person who is no longer in the directory`);
    }
    return {
      id: person.id,
      name: person.name,
      address: person.wallet,
      ada: adaString(lineNet(line)),
    };
  });
}

/** Accept a saved workspace on shape, not on size (same rule as the UI). */
export function isState(value: unknown): value is State {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<State>;
  return (
    Array.isArray(candidate.people) &&
    Array.isArray(candidate.runs) &&
    Boolean(candidate.wallet) &&
    typeof candidate.wallet === "object" &&
    Array.isArray(candidate.wallet?.policy?.signers)
  );
}

/**
 * Fill in members a caller may have omitted. Never replaces real data: a new
 * workspace with no people or runs is still a real workspace.
 */
export function normalizeState(value: State): State {
  return {
    ...value,
    people: value.people.map((person) => ({
      ...person,
      teamId: person.teamId ?? null,
    })),
    teams: value.teams ?? [],
    solo: value.solo ?? [],
    wallet: {
      ...value.wallet,
      address: value.wallet.address ?? "",
      balance: Number(value.wallet.balance) || 0,
      policy: {
        threshold: Math.max(1, Number(value.wallet.policy?.threshold) || 1),
        signers: value.wallet.policy?.signers ?? [],
      },
      activity: value.wallet.activity ?? [],
    },
    session: value.session ?? null,
    accounts: value.accounts ?? {},
    workspace: value.workspace ?? emptyState().workspace,
    schedules: value.schedules ?? [],
  };
}
