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

export type Kind = "Employee" | "Contractor" | "Contributor";
export type RunStatus = "draft" | "review" | "approved" | "settled";

/** The workspace runs on a fixed demo clock so the sample history always lines up. */
export const TODAY = "2026-10-23";
export const todayDate = () => new Date(`${TODAY}T09:00:00`);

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
  /** Removed from the directory but kept so past runs still add up. */
  archived?: boolean;
};

/**
 * A per-person extra on top of the base amount: a bonus or a deduction,
 * either a percentage of the base or a flat ADA figure.
 */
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

/** What the person actually receives for this line. */
export function adjustmentDelta(line: Line): number {
  const adj = line.adjust;
  if (!adj || !(adj.value > 0)) return 0;
  const raw = adj.mode === "pct" ? (line.amount * adj.value) / 100 : adj.value;
  const signed = adj.kind === "bonus" ? raw : -raw;
  return Math.round(signed * 100) / 100;
}

export const lineNet = (line: Line) =>
  Math.max(0, Math.round((line.amount + adjustmentDelta(line)) * 100) / 100);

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

/** What a run was created to cover. Team runs filter the recipient picker. */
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

/** A single transfer, paid outside a batch. No approval round. */
export type SoloPayment = {
  id: string;
  name: string;
  wallet: string;
  amount: number;
  memo: string;
  at: string;
  tx: Tx;
};

/** Manual money in or out of the demo funding wallet. */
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

export type Cadence = "weekly" | "biweekly" | "monthly";

/** A recurring run definition. Members are resolved when it fires. */
export type Schedule = {
  id: string;
  name: string;
  scope: RunScope;
  cadence: Cadence;
  /** YYYY-MM-DD of the next draft. */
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
  /** email → display name, so a returning sign-in keeps the person's name. */
  accounts?: Record<string, string>;
  workspace?: Workspace;
  schedules?: Schedule[];
};

const KEY = "bonko.app.v2";
const LEGACY_KEY = "bonko.app.v1";

const signers: Signer[] = [
  { id: "s1", name: "Lena Vogt", role: "Preparer", initials: "LV", tint: "#dce6dc" },
  { id: "s2", name: "Tomas Okafor", role: "Approver", initials: "TO", tint: "#dbe5ec" },
  { id: "s3", name: "Ana Rivera", role: "Approver", initials: "AR", tint: "#d7e3cd" },
];

const seedTeams: Team[] = [
  { id: "t-eng", name: "Engineering", tint: "#c7efd9" },
  { id: "t-design", name: "Design", tint: "#d9e0ec" },
  { id: "t-mkt", name: "Marketing", tint: "#e0ece4" },
  { id: "t-ops", name: "Operations", tint: "#d8e6e8" },
  { id: "t-growth", name: "Growth", tint: "#e6e3da" },
];

const seedPeople: Person[] = [
  { id: "p1", name: "Ana Rivera", initials: "AR", role: "Product designer", kind: "Employee", basis: "Fixed monthly", wallet: "addr1q9x4f2c8k", tint: "#d7e3cd", defaultAmount: 4200, teamId: "t-design" },
  { id: "p2", name: "Milo Chen", initials: "MC", role: "Brand studio", kind: "Contractor", basis: "Milestone 2", wallet: "addr1q8b71e2a", tint: "#dce7df", defaultAmount: 1850, teamId: "t-design" },
  { id: "p3", name: "Priya Nair", initials: "PN", role: "Docs contributor", kind: "Contributor", basis: "Per contribution", wallet: "addr1q98d30cc", tint: "#d9e0ec", defaultAmount: 620, teamId: "t-mkt" },
  { id: "p4", name: "Tomas Okafor", initials: "TO", role: "Platform engineer", kind: "Employee", basis: "Fixed monthly", wallet: "addr1q82a94dd", tint: "#dbe5ec", defaultAmount: 5400, teamId: "t-eng" },
  { id: "p5", name: "Lena Vogt", initials: "LV", role: "Finance ops", kind: "Employee", basis: "Fixed monthly", wallet: "addr1q9c118bb", tint: "#dce6dc", defaultAmount: 3900, teamId: "t-ops" },
  { id: "p6", name: "Ruth Adeyemi", initials: "RA", role: "Design partner", kind: "Contractor", basis: "Retainer", wallet: "addr1q7ee41f0", tint: "#dfe7e2", defaultAmount: 2400, teamId: "t-design" },
  { id: "p7", name: "Kenji Sato", initials: "KS", role: "Backend engineer", kind: "Employee", basis: "Fixed monthly", wallet: "addr1q6bb27e9", tint: "#dde3ee", defaultAmount: 4800, teamId: "t-eng" },
  { id: "p8", name: "Sofia Duarte", initials: "SD", role: "Community", kind: "Contributor", basis: "Per contribution", wallet: "addr1q5aa90c2", tint: "#e0ece4", defaultAmount: 480, teamId: "t-mkt" },
  { id: "p9", name: "Nadia Haddad", initials: "NH", role: "Copy studio", kind: "Contractor", basis: "Milestone 1", wallet: "addr1q4dd13b7", tint: "#d8e6e8", defaultAmount: 3100, teamId: "t-mkt" },
  { id: "p10", name: "Owen Blake", initials: "OB", role: "Support lead", kind: "Employee", basis: "Fixed monthly", wallet: "addr1q3cc52a1", tint: "#e3e9f0", defaultAmount: 4300, teamId: "t-ops" },
];

const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

const signerTints = ["#dce6dc", "#dbe5ec", "#d7e3cd", "#d9e0ec", "#dfe7e2"];

export function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function makeSigner(name: string, role: string, index = 0): Signer {
  return {
    id: uid("s"),
    name: name.trim() || "Signer",
    role: role.trim() || "Approver",
    initials: initialsOf(name) || "SG",
    tint: signerTints[index % signerTints.length],
  };
}

/** "Single key" for a 1-of-1, otherwise "2-of-3 multisig". */
export function policyLabel(policy: { threshold: number; signers: Signer[] }) {
  if (policy.signers.length <= 1) return "Single key";
  return `${policy.threshold}-of-${policy.signers.length} multisig`;
}

const txHash = () => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const block = () => 11496000 + Math.floor(Math.random() * 900);

/** The same eight people, paid at slightly different rates each cycle. */
function batch(scale: number): Line[] {
  return seedPeople.slice(0, 8).map((p) => ({
    personId: p.id,
    amount: Math.round((p.defaultAmount * scale) / 10) * 10,
    basis: p.basis,
  }));
}

function settledRun(
  id: string,
  name: string,
  period: string,
  date: string,
  scale: number,
  tx: { hash: string; block: number; fee: string },
  signerIds: [string, string],
): Run {
  return {
    id,
    name,
    period,
    createdAt: date,
    status: "settled",
    signatures: signerIds.map((signerId, i) => ({
      signerId,
      at: `${date}T${i === 0 ? "09:12" : "10:04"}:00`,
    })),
    tx: { ...tx, at: `${date}T10:06:00` },
    lines: batch(scale),
  };
}

const seedRuns: Run[] = [
  {
    id: "r-oct",
    name: "October run",
    period: "October 2026",
    createdAt: "2026-10-20",
    status: "draft",
    signatures: [],
    lines: batch(1),
  },
  settledRun("r-sep", "September run", "September 2026", "2026-09-26", 1.06, { hash: "9f3c41e7b2a8d0c5e1a7", block: 11482331, fee: "0.17" }, ["s1", "s2"]),
  settledRun("r-aug", "August run", "August 2026", "2026-08-28", 0.97, { hash: "4d81aa02c7f6b9130e55", block: 11204718, fee: "0.16" }, ["s1", "s3"]),
  settledRun("r-jul", "July run", "July 2026", "2026-07-24", 1.22, { hash: "b62e07d1f4a90c83aa21", block: 11148260, fee: "0.17" }, ["s1", "s2"]),
  settledRun("r-jun", "June run", "June 2026", "2026-06-26", 0.82, { hash: "7a0c5b93e2d84f16c9bb", block: 11017442, fee: "0.16" }, ["s1", "s3"]),
  settledRun("r-may", "May run", "May 2026", "2026-05-22", 0.9, { hash: "3e91c7a0b5d26f84e10d", block: 10892215, fee: "0.17" }, ["s1", "s2"]),
];

const seedSolo: SoloPayment[] = [
  {
    id: "sp1",
    name: "Chainflip audit",
    wallet: "addr1q8audit3k2f9x0d",
    amount: 1800,
    memo: "Security review, final invoice",
    at: "2026-09-30",
    tx: { hash: "5c2a91be74d0f38a6b12", block: 11490112, fee: "0.17", at: "2026-09-30T11:02:00" },
  },
  {
    id: "sp2",
    name: "Podcast edit",
    wallet: "addr1q7podcast4m1z8c",
    amount: 450,
    memo: "Episode 14–16",
    at: "2026-10-12",
    tx: { hash: "c81f30da5b7e29c4f0aa", block: 11509734, fee: "0.16", at: "2026-10-12T15:40:00" },
  },
];

const seedSchedules: Schedule[] = [
  {
    id: "sc-payroll",
    name: "Monthly payroll",
    scope: { kind: "company" },
    cadence: "monthly",
    nextDate: "2026-10-30",
    active: true,
    createdAt: "2026-07-01",
  },
  {
    id: "sc-design",
    name: "Design retainer",
    scope: { kind: "team", teamId: "t-design" },
    cadence: "monthly",
    nextDate: "2026-11-01",
    active: true,
    createdAt: "2026-08-04",
  },
];

const seedWorkspace: Workspace = {
  name: "Northwind Studio",
  setupComplete: true,
  createdAt: "2026-01-12",
};

function emptyState(): State {
  return {
    people: [],
    teams: [],
    runs: [],
    solo: [],
    wallet: { address: "", balance: 0, policy: { threshold: 2, signers } },
    session: null,
    workspace: seedWorkspace,
    schedules: [],
  };
}

const seed: State = {
  people: seedPeople,
  teams: seedTeams,
  runs: seedRuns,
  solo: seedSolo,
  wallet: {
    address: "addr1qx2kd9m4f7p0svy8n3c6hzt5e2rqw7lkj4u",
    balance: 152430,
    policy: { threshold: 2, signers },
  },
  session: null,
  workspace: seedWorkspace,
  schedules: seedSchedules,
};

const TEAM_IDS = seedTeams.map((t) => t.id);

export const CADENCE_LABEL: Record<Cadence, string> = {
  weekly: "Every week",
  biweekly: "Every two weeks",
  monthly: "Every month",
};

export function advanceDate(iso: string, cadence: Cadence): string {
  const d = new Date(`${iso}T09:00:00`);
  if (!Number.isFinite(d.getTime())) return iso;
  if (cadence === "weekly") d.setDate(d.getDate() + 7);
  else if (cadence === "biweekly") d.setDate(d.getDate() + 14);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/** Who a scope covers right now. New people join a recurring schedule. */
export function scopeMembers(state: State, scope: RunScope): Person[] {
  return membersFor(state.people, scope);
}

function membersFor(people: Person[], scope: RunScope): Person[] {
  if (scope.kind === "blank") return [];
  if (scope.kind === "team" && scope.teamId)
    return people.filter((p) => p.teamId === scope.teamId && !p.archived);
  return people.filter((p) => !p.archived);
}

export function scopeLabel(scope: RunScope, teams: Team[]) {
  if (scope.kind === "team") return teams.find((t) => t.id === scope.teamId)?.name ?? "Team";
  if (scope.kind === "company") return "Whole company";
  return "Blank";
}

/** v1 stored people without a team; give them one by role so nothing is lost. */
function migrate(old: Partial<State> & { people?: Person[] }): State {
  const people = (old.people ?? seedPeople).map((p, i) => ({
    ...p,
    teamId: p.teamId ?? TEAM_IDS[i % TEAM_IDS.length],
  }));
  return {
    people,
    teams: old.teams ?? seedTeams,
    runs: old.runs ?? seedRuns,
    solo: old.solo ?? [],
    wallet: old.wallet ?? seed.wallet,
    session: old.session ?? null,
    workspace: old.workspace ?? seedWorkspace,
    schedules: old.schedules ?? seedSchedules,
    accounts: old.accounts ?? {},
  };
}

/**
 * Accept a saved workspace on shape, not on size. A new company with no people
 * or no runs yet is still a real workspace — never replace it with the sample.
 */
function validState(value: unknown): value is State {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<State>;
  return (
    Array.isArray(candidate.people) &&
    Array.isArray(candidate.runs) &&
    Boolean(candidate.wallet) &&
    typeof candidate.wallet === "object"
  );
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validState(parsed)) {
        return {
          ...parsed,
          teams: parsed.teams ?? [],
          solo: parsed.solo ?? [],
          people: parsed.people.map((p) => ({ ...p, teamId: p.teamId ?? null })),
          wallet: { ...parsed.wallet, activity: parsed.wallet.activity ?? [] },
          session: parsed.session ?? null,
          workspace: parsed.workspace ?? seedWorkspace,
          schedules: parsed.schedules ?? [],
          accounts: parsed.accounts ?? {},
        };
      }
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy);
      if (validState(parsed)) return migrate(parsed);
    }
  } catch {
    /* fall through to the sample workspace */
  }
  return seed;
}

export type CheckResult = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
};

export type RunView = {
  run: Run;
  lines: (Line & { person: Person; team?: Team })[];
  total: number;
  checks: CheckResult[];
  failing: number;
  signaturesNeeded: number;
  funded: boolean;
  free: number;
  teams: number;
  bonusTotal: number;
  deductionTotal: number;
};

type AppApi = {
  state: State;
  personById: (id: string) => Person | undefined;
  teamById: (id: string | null) => Team | undefined;
  view: (runId: string) => RunView | undefined;
  createRun: (options?: { teamId?: string; scope?: "team" | "company" | "blank"; name?: string }) => string;
  submitRun: (id: string) => void;
  signRun: (id: string, signerId: string) => void;
  settleRun: (id: string) => void;
  addRecipient: (id: string, personId: string) => void;
  removeRecipient: (id: string, personId: string) => void;
  setLineAmount: (id: string, personId: string, amount: number) => void;
  setLineBasis: (id: string, personId: string, basis: string) => void;
  setLineNote: (id: string, personId: string, note: string) => void;
  setLineAdjust: (id: string, personId: string, adjust: Adjustment | null) => void;
  adjustRun: (id: string, pct: number) => void;
  renameRun: (id: string, patch: { name?: string; period?: string }) => void;
  duplicateRun: (id: string) => string | undefined;
  addPerson: (input: Omit<Person, "id" | "initials" | "tint" | "archived">) => void;
  updatePerson: (id: string, patch: Partial<Person>) => void;
  archivePerson: (id: string) => void;
  restorePerson: (id: string) => void;
  addTeam: (name: string, memberIds?: string[]) => string;
  renameTeam: (id: string, name: string) => boolean;
  deleteTeam: (id: string) => void;
  deleteRun: (id: string) => void;
  deposit: (amount: number, note?: string) => void;
  withdraw: (amount: number, note?: string) => void;
  setThreshold: (n: number) => void;
  setPolicy: (next: { signers?: Signer[]; threshold?: number }) => void;
  addSigner: (input: { name: string; role?: string }) => void;
  removeSigner: (id: string) => void;
  signIn: (email: string, name?: string) => void;
  signOut: () => void;
  startWorkspace: (input: { name: string; mode: "sample" | "fresh" }) => void;
  completeSetup: (input: {
    name: string;
    teamName?: string;
    people?: { name: string; role: string; amount: number; basis?: string }[];
    wallet?: {
      address?: string;
      balance?: number;
      threshold?: number;
      signerMode?: "single" | "multi";
    };
  }) => void;
  updateWorkspace: (patch: Partial<Workspace>) => void;
  addSchedule: (input: {
    name: string;
    scope: RunScope;
    cadence: Cadence;
    nextDate: string;
  }) => string;
  updateSchedule: (id: string, patch: Partial<Schedule>) => void;
  deleteSchedule: (id: string) => void;
  runScheduleNow: (id: string) => string | undefined;
  paySolo: (input: { name: string; wallet: string; amount: number; memo: string }) => string;
  reset: () => void;
};

const Ctx = createContext<AppApi | null>(null);

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Bulk percentage moves change the base amount; bonuses and deductions are untouched. */

/** Changing money after submission invalidates approvals and reopens the run. */
const reopened = (run: Run): Run =>
  run.status === "review" || run.status === "approved"
    ? { ...run, status: "draft", signatures: [] }
    : run;

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable — the app still works in memory */
    }
  }, [state]);

  const personById = useCallback(
    (id: string) => state.people.find((p) => p.id === id),
    [state.people],
  );

  const teamById = useCallback(
    (id: string | null) => (id ? state.teams.find((t) => t.id === id) : undefined),
    [state.teams],
  );

  const view = useCallback(
    (runId: string): RunView | undefined => {
      const run = state.runs.find((r) => r.id === runId);
      if (!run) return undefined;
      const lines = run.lines
        .map((line) => {
          const person = state.people.find((p) => p.id === line.personId);
          return person
            ? { ...line, person, team: state.teams.find((t) => t.id === person.teamId) }
            : null;
        })
        .filter((line): line is NonNullable<typeof line> => Boolean(line));
      const total = round2(lines.reduce((sum, line) => sum + lineNet(line), 0));
      const wallets = lines.map((l) => l.person.wallet);
      const duplicate = wallets.some((w, i) => wallets.indexOf(w) !== i);
      const badWallet = lines.find((l) => !/^addr1[0-9a-z]{8,}/.test(l.person.wallet));
      const missingBasis = lines.find((l) => !l.basis.trim());
      const badAmount = lines.find((l) => !(lineNet(l) > 0));
      const bonusTotal = round2(
        lines.reduce((sum, l) => sum + Math.max(0, adjustmentDelta(l)), 0),
      );
      const deductionTotal = round2(
        lines.reduce((sum, l) => sum + Math.min(0, adjustmentDelta(l)), 0),
      );
      const funded = state.wallet.balance >= total;
      const checks: CheckResult[] = [
        {
          id: "empty",
          label: "Run has recipients",
          ok: lines.length > 0,
          detail: lines.length ? `${lines.length} people` : "Add at least one recipient",
        },
        {
          id: "amounts",
          label: "Amounts are positive",
          ok: !badAmount,
          detail: badAmount
            ? `${badAmount.person.name}'s net pay is zero`
            : "Every line pays something after bonuses and deductions",
        },
        {
          id: "wallets",
          label: "Wallet addresses valid",
          ok: !badWallet,
          detail: badWallet
            ? `${badWallet.person.name} has a malformed address`
            : "Every address is a valid Cardano address",
        },
        {
          id: "duplicate",
          label: "No duplicate wallets",
          ok: !duplicate,
          detail: duplicate ? "Two recipients share a wallet" : "One wallet per person",
        },
        {
          id: "basis",
          label: "Pay basis set",
          ok: !missingBasis,
          detail: missingBasis ? `${missingBasis.person.name} has no basis` : "Every line says why it's paid",
        },
        {
          id: "funds",
          label: "Funding covers the total",
          ok: funded,
          detail: funded
            ? `${total.toLocaleString("en-US")} ADA against ${state.wallet.balance.toLocaleString("en-US")} ADA`
            : "Top up the funding wallet",
        },
      ];
      return {
        run,
        lines,
        total,
        checks,
        failing: checks.filter((c) => !c.ok).length,
        signaturesNeeded: Math.max(0, state.wallet.policy.threshold - run.signatures.length),
        funded,
        free: round2(state.wallet.balance - total),
        teams: new Set(lines.map((l) => l.person.teamId).filter(Boolean)).size,
        bonusTotal,
        deductionTotal,
      };
    },
    [state.runs, state.people, state.teams, state.wallet],
  );

  const createRun = useCallback(
    (options?: { teamId?: string; scope?: "team" | "company" | "blank"; name?: string }) => {
      const id = uid("r");
      const now = todayDate();
      const scope = options?.scope ?? "team";
      setState((prev) => {
        const team = options?.teamId ? prev.teams.find((t) => t.id === options.teamId) : undefined;
        const people = membersFor(prev.people, {
          kind: scope,
          ...(team ? { teamId: team.id } : {}),
        });
        const name =
          options?.name ??
          (scope === "team" && team
            ? `${team.name} run`
            : scope === "company"
              ? "Company-wide run"
              : "New run");
        return {
          ...prev,
          runs: [
            {
              id,
              name,
              period: now.toLocaleString("en-US", { month: "long", year: "numeric" }),
              createdAt: TODAY,
              status: "draft" as RunStatus,
              signatures: [],
              scope: {
                kind: scope,
                ...(scope === "team" && team ? { teamId: team.id } : {}),
              },
              lines: people.map((p) => ({
                personId: p.id,
                amount: p.defaultAmount,
                basis: p.basis,
              })),
            },
            ...prev.runs,
          ],
        };
      });
      return id;
    },
    [],
  );

  const submitRun = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.map((r) =>
        r.id === id && r.status === "draft" ? { ...r, status: "review" } : r,
      ),
    }));
  }, []);

  const signRun = useCallback((id: string, signerId: string) => {
    setState((prev) => {
      const threshold = prev.wallet.policy.threshold;
      return {
        ...prev,
        runs: prev.runs.map((r) => {
          if (r.id !== id) return r;
          if (r.signatures.some((s) => s.signerId === signerId)) return r;
          const signatures = [...r.signatures, { signerId, at: new Date().toISOString() }];
          return {
            ...r,
            signatures,
            status: signatures.length >= threshold ? ("approved" as RunStatus) : r.status,
          };
        }),
      };
    });
  }, []);

  const settleRun = useCallback((id: string) => {
    setState((prev) => {
      const run = prev.runs.find((r) => r.id === id);
      const total = run?.lines.reduce((s, l) => s + lineNet(l), 0) ?? 0;
      return {
        ...prev,
        wallet: { ...prev.wallet, balance: round2(prev.wallet.balance - total) },
        runs: prev.runs.map((r) =>
          r.id === id && r.status === "approved"
            ? {
                ...r,
                status: "settled" as RunStatus,
                tx: { hash: txHash(), block: block(), fee: "0.17", at: new Date().toISOString() },
              }
            : r,
        ),
      };
    });
  }, []);

  const addRecipient = useCallback((id: string, personId: string) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.map((r) => {
        if (r.id !== id || r.lines.some((l) => l.personId === personId)) return r;
        const person = prev.people.find((p) => p.id === personId);
        if (!person) return r;
        return reopened({
          ...r,
          lines: [
            ...r.lines,
            { personId, amount: person.defaultAmount, basis: person.basis },
          ],
        });
      }),
    }));
  }, []);

  const removeRecipient = useCallback((id: string, personId: string) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.map((r) =>
        r.id === id
          ? reopened({ ...r, lines: r.lines.filter((l) => l.personId !== personId) })
          : r,
      ),
    }));
  }, []);

  const editLine = useCallback(
    (id: string, personId: string, patch: Partial<Line>) => {
      setState((prev) => ({
        ...prev,
        runs: prev.runs.map((r) =>
          r.id === id
            ? reopened({
                ...r,
                lines: r.lines.map((l) => (l.personId === personId ? { ...l, ...patch } : l)),
              })
            : r,
        ),
      }));
    },
    [],
  );

  const setLineAmount = useCallback(
    (id: string, personId: string, amount: number) =>
      editLine(id, personId, { amount: Math.max(0, round2(amount)) }),
    [editLine],
  );

  const setLineBasis = useCallback(
    (id: string, personId: string, basis: string) => editLine(id, personId, { basis }),
    [editLine],
  );

  const setLineNote = useCallback(
    (id: string, personId: string, note: string) => editLine(id, personId, { note }),
    [editLine],
  );

  const setLineAdjust = useCallback(
    (id: string, personId: string, adjust: Adjustment | null) =>
      editLine(id, personId, { adjust: adjust ?? undefined }),
    [editLine],
  );

  const adjustRun = useCallback((id: string, pct: number) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.map((r) =>
        r.id === id
          ? reopened({
              ...r,
              lines: r.lines.map((l) => ({
                ...l,
                amount: Math.max(0, round2((l.amount * (100 + pct)) / 100)),
              })),
            })
          : r,
      ),
    }));
  }, []);

  const renameRun = useCallback((id: string, patch: { name?: string; period?: string }) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.map((r) => {
        if (r.id !== id) return r;
        const name = patch.name !== undefined ? patch.name.trim().slice(0, 60) : r.name;
        return {
          ...r,
          name: name || "Untitled run",
          period: patch.period !== undefined ? patch.period.trim() || r.period : r.period,
        };
      }),
    }));
  }, []);

  const duplicateRun = useCallback((id: string) => {
    const source = state.runs.find((r) => r.id === id);
    if (!source) return undefined;
    const nextId = uid("r");
    setState((prev) => ({
      ...prev,
      runs: [
        {
          id: nextId,
          name: `${source.name} (copy)`,
          period: source.period,
          createdAt: TODAY,
          status: "draft" as RunStatus,
          signatures: [],
          scope: source.scope,
          lines: source.lines.map((line) => ({ ...line })),
        },
        ...prev.runs,
      ],
    }));
    return nextId;
  }, [state.runs]);

  const addPerson = useCallback(
    (input: Omit<Person, "id" | "initials" | "tint">) => {
      const initials = input.name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
      const tints = ["#d7e3cd", "#dce7df", "#d9e0ec", "#dbe5ec", "#e0ece4"];
      setState((prev) => ({
        ...prev,
        people: [
          ...prev.people,
          {
            ...input,
            id: uid("p"),
            initials,
            tint: tints[prev.people.length % tints.length],
          },
        ],
      }));
    },
    [],
  );

  const updatePerson = useCallback((id: string, patch: Partial<Person>) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) =>
        p.id === id
          ? {
              ...p,
              ...patch,
              initials:
                patch.name !== undefined
                  ? patch.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase() ?? "")
                      .join("")
                  : p.initials,
            }
          : p,
      ),
    }));
  }, []);

  const addTeam = useCallback(
    (name: string, memberIds: string[] = []) => {
      const clean = name.trim();
      const members = new Set(memberIds);
      // Team names are unique: picking an existing name just moves people into it.
      const existing = state.teams.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (existing) {
        if (members.size) {
          setState((prev) => ({
            ...prev,
            people: prev.people.map((p) => (members.has(p.id) ? { ...p, teamId: existing.id } : p)),
          }));
        }
        return existing.id;
      }
      const id = uid("t");
      const tints = ["#c7efd9", "#d9e0ec", "#e0ece4", "#d8e6e8", "#e6e3da"];
      setState((prev) => ({
        ...prev,
        teams: [
          ...prev.teams,
          { id, name: clean, tint: tints[prev.teams.length % tints.length] },
        ],
        // A person belongs to one team at a time; adding them here moves them.
        people: prev.people.map((p) => (members.has(p.id) ? { ...p, teamId: id } : p)),
      }));
      return id;
    },
    [state.teams],
  );

  const paySolo = useCallback(
    (input: { name: string; wallet: string; amount: number; memo: string }) => {
      const id = uid("sp");
      const amount = round2(input.amount);
      setState((prev) => ({
        ...prev,
        wallet: { ...prev.wallet, balance: round2(prev.wallet.balance - amount) },
        solo: [
          {
            id,
            name: input.name.trim() || "One-off payment",
            wallet: input.wallet.trim(),
            amount,
            memo: input.memo.trim(),
            at: TODAY,
            tx: { hash: txHash(), block: block(), fee: "0.16", at: new Date().toISOString() },
          },
          ...prev.solo,
        ],
      }));
      return id;
    },
    [],
  );

  const archivePerson = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) => (p.id === id ? { ...p, archived: true } : p)),
      // Keep their line in past runs, but don't leave them in future pickers.
    }));
  }, []);

  const restorePerson = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) => (p.id === id ? { ...p, archived: false } : p)),
    }));
  }, []);

  const deleteRun = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      runs: prev.runs.filter((r) => r.id !== id || r.status === "settled"),
    }));
  }, []);

  const renameTeam = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (clean.length < 2) return false;
      const clash = state.teams.some(
        (t) => t.id !== id && t.name.toLowerCase() === clean.toLowerCase(),
      );
      if (clash) return false;
      setState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) => (t.id === id ? { ...t, name: clean } : t)),
      }));
      return true;
    },
    [state.teams],
  );

  const deleteTeam = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      teams: prev.teams.filter((t) => t.id !== id),
      people: prev.people.map((p) => (p.teamId === id ? { ...p, teamId: null } : p)),
    }));
  }, []);

  const moveMoney = useCallback(
    (kind: LedgerEntry["kind"], raw: number, note?: string) => {
      const amount = round2(raw);
      if (!(amount > 0)) return;
      setState((prev) => {
        const delta = kind === "deposit" ? amount : -amount;
        const next = round2(prev.wallet.balance + delta);
        if (next < 0) return prev;
        const entry: LedgerEntry = {
          id: uid("l"),
          kind,
          amount,
          at: TODAY,
          ...(note?.trim() ? { note: note.trim() } : {}),
        };
        return {
          ...prev,
          wallet: {
            ...prev.wallet,
            balance: next,
            activity: [entry, ...(prev.wallet.activity ?? [])],
          },
        };
      });
    },
    [],
  );

  const deposit = useCallback(
    (amount: number, note?: string) => moveMoney("deposit", amount, note),
    [moveMoney],
  );

  const withdraw = useCallback(
    (amount: number, note?: string) => moveMoney("withdrawal", amount, note),
    [moveMoney],
  );

  /**
   * Policy changes apply immediately to runs that aren't settled: signatures
   * from keys that left the policy stop counting, and a run that no longer has
   * enough signatures drops back to review. Settled runs are history.
   */
  const applyPolicy = useCallback(
    (prev: State, signers: Signer[], threshold: number): State => {
      const ids = new Set(signers.map((s) => s.id));
      return {
        ...prev,
        wallet: { ...prev.wallet, policy: { signers, threshold } },
        runs: prev.runs.map((run) => {
          if (run.status === "settled" || run.signatures.length === 0) return run;
          const signatures = run.signatures.filter((sig) => ids.has(sig.signerId));
          if (run.status === "draft") return { ...run, signatures };
          const next: RunStatus =
            signatures.length >= threshold ? "approved" : "review";
          return { ...run, signatures, status: next };
        }),
      };
    },
    [],
  );

  const setThreshold = useCallback(
    (n: number) => {
      setState((prev) => {
        const threshold = Math.min(
          prev.wallet.policy.signers.length,
          Math.max(1, Math.round(n)),
        );
        return applyPolicy(prev, prev.wallet.policy.signers, threshold);
      });
    },
    [applyPolicy],
  );

  /** Replace the key set and/or threshold. One key is always valid. */
  const setPolicy = useCallback(
    (next: { signers?: Signer[]; threshold?: number }) => {
      setState((prev) => {
        const signers =
          next.signers && next.signers.length > 0 ? next.signers : prev.wallet.policy.signers;
        const raw = next.threshold ?? prev.wallet.policy.threshold;
        const threshold = Math.min(signers.length, Math.max(1, Math.round(raw)));
        return applyPolicy(prev, signers, threshold);
      });
    },
    [applyPolicy],
  );

  const addSigner = useCallback(
    (input: { name: string; role?: string }) => {
      setState((prev) => {
        const signers = prev.wallet.policy.signers;
        if (signers.length >= 3) return prev;
        if (signers.some((s) => s.name.toLowerCase() === input.name.trim().toLowerCase()))
          return prev;
        const next = [
          ...signers,
          makeSigner(input.name, input.role ?? "Approver", signers.length),
        ];
        // A second key means this is no longer a solo wallet.
        const threshold = Math.max(
          prev.wallet.policy.threshold,
          Math.min(2, next.length),
        );
        return applyPolicy(prev, next, threshold);
      });
    },
    [applyPolicy],
  );

  const removeSigner = useCallback(
    (id: string) => {
      setState((prev) => {
        const signers = prev.wallet.policy.signers;
        if (signers.length <= 1) return prev;
        const next = signers.filter((s) => s.id !== id);
        const threshold = Math.min(next.length, Math.max(1, prev.wallet.policy.threshold));
        return applyPolicy(prev, next, threshold);
      });
    },
    [applyPolicy],
  );

  /* ------------------------------------------------------------ accounts */

  const signIn = useCallback((email: string, name?: string) => {
    const clean = email.trim().toLowerCase();
    setState((prev) => {
      // Remember the name that belongs to an email so signing back in keeps it.
      const remembered = prev.accounts?.[clean];
      const display =
        name?.trim() ||
        remembered ||
        clean
          .split("@")[0]
          .split(/[._-]+/)
          .filter(Boolean)
          .map((part) => part[0]?.toUpperCase() + part.slice(1))
          .join(" ") ||
        "You";
      return {
        ...prev,
        accounts: { ...(prev.accounts ?? {}), [clean]: display },
        session: { email: clean, name: display, at: new Date().toISOString() },
      };
    });
  }, []);

  const signOut = useCallback(() => {
    setState((prev) => ({ ...prev, session: null }));
  }, []);

  const startWorkspace = useCallback((input: { name: string; mode: "sample" | "fresh" }) => {
    setState((prev) => {
      const base = input.mode === "sample" ? seed : emptyState();
      return {
        ...base,
        session: prev.session ?? null,
        accounts: prev.accounts ?? {},
        workspace: {
          name: input.name.trim() || "My workspace",
          setupComplete: input.mode === "sample",
          createdAt: TODAY,
        },
        schedules: input.mode === "sample" ? seedSchedules : [],
      };
    });
  }, []);

  const completeSetup = useCallback(
    (input: {
      name: string;
      teamName?: string;
      people?: { name: string; role: string; amount: number; basis?: string }[];
      wallet?: {
      address?: string;
      balance?: number;
      threshold?: number;
      signerMode?: "single" | "multi";
    };
    }) => {
      setState((prev) => {
        const tints = ["#c7efd9", "#d9e0ec", "#e0ece4", "#d8e6e8", "#e6e3da"];
        const teamName = input.teamName?.trim();
        const teamId = teamName ? uid("t") : null;
        const people: Person[] = (input.people ?? [])
          .filter((p) => p.name.trim())
          .map((p, i) => ({
            id: uid("p"),
            name: p.name.trim(),
            initials: p.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() ?? "")
              .join(""),
            role: p.role.trim() || "Contributor",
            kind: "Employee" as Kind,
            basis: p.basis?.trim() || "Fixed monthly",
            wallet: `addr1q9${(i + 1).toString().padStart(2, "0")}setup${(i + 7).toString(36)}k`,
            tint: tints[i % tints.length],
            defaultAmount: p.amount || 0,
            teamId,
          }));
        const ownerName = prev.session?.name ?? "Owner";
        const owner: Signer = {
          id: uid("s"),
          name: ownerName,
          role: "Owner",
          initials: initialsOf(ownerName) || "OW",
          tint: signerTints[0],
        };
        const teammates = people
          .slice(0, 2)
          .map((p, i) => makeSigner(p.name, p.role, i + 1));
        const signerMode = input.wallet?.signerMode ?? "multi";
        const signers =
          signerMode === "single" ? [owner] : [owner, ...teammates].slice(0, 3);
        const threshold =
          signerMode === "single"
            ? 1
            : Math.min(signers.length, Math.max(2, input.wallet?.threshold ?? 2));

        return {
          ...prev,
          teams:
            teamId && teamName
              ? [...prev.teams, { id: teamId, name: teamName, tint: tints[0] }]
              : prev.teams,
          people: [...prev.people, ...people],
          wallet: {
            ...prev.wallet,
            address: input.wallet?.address?.trim() || prev.wallet.address || "addr1qx2kd9m4f7p0svy8n3c6hzt5e2rqw7lkj4u",
            balance: Math.max(0, input.wallet?.balance ?? prev.wallet.balance),
            policy: { signers, threshold },
          },
          workspace: {
            name: input.name.trim() || prev.workspace?.name || "My workspace",
            setupComplete: true,
            createdAt: prev.workspace?.createdAt ?? TODAY,
          },
        };
      });
    },
    [],
  );

  const updateWorkspace = useCallback((patch: Partial<Workspace>) => {
    setState((prev) => ({
      ...prev,
      workspace: {
        name: prev.workspace?.name ?? "My workspace",
        setupComplete: prev.workspace?.setupComplete ?? true,
        createdAt: prev.workspace?.createdAt ?? TODAY,
        ...patch,
      },
    }));
  }, []);

  /* ----------------------------------------------------------- schedules */

  const addSchedule = useCallback(
    (input: { name: string; scope: RunScope; cadence: Cadence; nextDate: string }) => {
      const id = uid("sc");
      setState((prev) => ({
        ...prev,
        schedules: [
          ...(prev.schedules ?? []),
          {
            id,
            name: input.name.trim() || "Recurring run",
            scope: input.scope,
            cadence: input.cadence,
            nextDate: input.nextDate,
            active: true,
            createdAt: TODAY,
          },
        ],
      }));
      return id;
    },
    [],
  );

  const updateSchedule = useCallback((id: string, patch: Partial<Schedule>) => {
    setState((prev) => ({
      ...prev,
      schedules: (prev.schedules ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const deleteSchedule = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      schedules: (prev.schedules ?? []).filter((s) => s.id !== id),
    }));
  }, []);

  const draftFromSchedule = useCallback(
    (prev: State, schedule: Schedule): Run => {
      const people = membersFor(prev.people, schedule.scope);
      const now = todayDate();
      return {
        id: uid("r"),
        name: schedule.name,
        period: now.toLocaleString("en-US", { month: "long", year: "numeric" }),
        createdAt: TODAY,
        status: "draft" as RunStatus,
        signatures: [],
        scope: schedule.scope,
        lines: people.map((p) => ({ personId: p.id, amount: p.defaultAmount, basis: p.basis })),
      };
    },
    [],
  );

  const runScheduleNow = useCallback(
    (id: string) => {
      const schedule = (state.schedules ?? []).find((s) => s.id === id);
      if (!schedule) return undefined;
      // Nobody in scope means no draft — an empty payroll would be noise.
      if (membersFor(state.people, schedule.scope).length === 0) return undefined;
      const run = draftFromSchedule(state, schedule);
      setState((prev) => ({
        ...prev,
        runs: [run, ...prev.runs],
        schedules: (prev.schedules ?? []).map((s) =>
          s.id === id
            ? { ...s, nextDate: advanceDate(s.nextDate, s.cadence), lastRunAt: TODAY }
            : s,
        ),
      }));
      return run.id;
    },
    [state, draftFromSchedule],
  );

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* ignore */
    }
    setState((prev) => ({
      ...seed,
      session: prev.session ?? null,
      accounts: prev.accounts ?? {},
      workspace: prev.workspace ?? seedWorkspace,
    }));
  }, []);

  // On load, a schedule whose date has passed becomes one draft and moves on.
  const materialized = useRef(false);
  useEffect(() => {
    if (materialized.current) return;
    if (!state.workspace?.setupComplete) return;
    materialized.current = true;
    setState((prev) => {
      // A schedule with an empty scope waits: no empty drafts, and its date
      // stays due (visible as overdue) until there is someone to pay.
      const due = (prev.schedules ?? []).filter(
        (s) =>
          s.active &&
          s.nextDate <= TODAY &&
          membersFor(prev.people, s.scope).length > 0,
      );
      if (due.length === 0) return prev;
      const runs = [...prev.runs];
      const schedules = (prev.schedules ?? []).map((schedule) => {
        if (!due.some((d) => d.id === schedule.id)) return schedule;
        runs.unshift({
          id: uid("r"),
          name: schedule.name,
          period: todayDate().toLocaleString("en-US", { month: "long", year: "numeric" }),
          createdAt: TODAY,
          status: "draft" as RunStatus,
          signatures: [],
          scope: schedule.scope,
          lines: membersFor(prev.people, schedule.scope).map((p) => ({
            personId: p.id,
            amount: p.defaultAmount,
            basis: p.basis,
          })),
        });
        return {
          ...schedule,
          nextDate: advanceDate(schedule.nextDate, schedule.cadence),
          lastRunAt: TODAY,
        };
      });
      return { ...prev, runs, schedules };
    });
  }, [state.workspace?.setupComplete]);

  const api = useMemo<AppApi>(
    () => ({
      state,
      personById,
      teamById,
      view,
      createRun,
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
      addPerson,
      updatePerson,
      archivePerson,
      restorePerson,
      addTeam,
      renameTeam,
      deleteTeam,
      deleteRun,
      deposit,
      withdraw,
      setThreshold,
      setPolicy,
      addSigner,
      removeSigner,
      signIn,
      signOut,
      startWorkspace,
      completeSetup,
      updateWorkspace,
      addSchedule,
      updateSchedule,
      deleteSchedule,
      runScheduleNow,
      paySolo,
      reset,
    }),
    [
      state,
      personById,
      teamById,
      view,
      createRun,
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
      addPerson,
      updatePerson,
      archivePerson,
      restorePerson,
      addTeam,
      renameTeam,
      deleteTeam,
      deleteRun,
      deposit,
      withdraw,
      setThreshold,
      setPolicy,
      addSigner,
      removeSigner,
      signIn,
      signOut,
      startWorkspace,
      completeSetup,
      updateWorkspace,
      addSchedule,
      updateSchedule,
      deleteSchedule,
      runScheduleNow,
      paySolo,
      reset,
    ],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
