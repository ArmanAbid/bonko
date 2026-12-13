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

import { api as bonkoApi } from "../lib/api";
import { isoDate } from "../lib/dates";

export type Kind = "Employee" | "Contractor" | "Contributor";

/** One validated CSV row on its way into a draft run. */
export type ImportRow = {
  name: string;
  wallet: string;
  amount: number;
  basis?: string;
  note?: string;
};
export type RunStatus = "draft" | "review" | "approved" | "settled";

/**
 * The workspace runs on the real date: a run created today is dated today, and
 * approvals and payments carry the actual time. The sample workspace is built
 * relative to it (see `monthDate`), so the demo history never looks stale.
 */
export const TODAY = isoDate(new Date());
export const todayDate = () => new Date(`${TODAY}T09:00:00`);

/** A Cardano address with a plausible bech32 payload, testnet or mainnet. */
export const isCardanoAddress = (value: string) =>
  /^(addr|addr_test)1[0-9a-z]{50,}$/.test(value.trim());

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
  /** True for the seeded history: a receipt that never happened on chain. */
  sample?: boolean;
  /**
   * Set when the run was too large for one transaction. `hash` is the last
   * batch; this is every batch, in submission order.
   */
  batches?: { hash: string; fee: string }[];
};

/** What a run was created to cover. Team runs filter the recipient picker. */
export type RunScope = {
  kind: "company" | "team" | "blank";
  teamId?: string;
};

/** What the wallet returned when an admin confirmed an approval. */
export type SignatureProof = {
  /** CBOR COSE signature over `payload`. */
  signature: string;
  /** CBOR COSE key that signed. Equal keys mean the same wallet. */
  key: string;
  /** Bech32 address the wallet exposed. */
  address: string;
  /** The exact message that was signed, so the proof can be re-checked. */
  payload: string;
  networkId: 0 | 1;
};

export type Signature = { signerId: string; at: string; proof?: SignatureProof };

export type Run = {
  id: string;
  name: string;
  period: string;
  createdAt: string;
  status: RunStatus;
  lines: Line[];
  signatures: Signature[];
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

/**
 * A new workspace is empty on purpose: no people, no history, no address and
 * no balance until someone adds them or connects a wallet. Nothing here is
 * invented, so a screenshot of the app is a screenshot of real data.
 */
function emptyState(): State {
  return {
    people: [],
    teams: [],
    runs: [],
    solo: [],
    wallet: { address: "", balance: 0, policy: { threshold: 1, signers: [] } },
    session: null,
    workspace: { name: "", setupComplete: false, createdAt: TODAY },
    schedules: [],
  };
}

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
  const base = emptyState();
  const people = (old.people ?? []).map((p) => ({ ...p, teamId: p.teamId ?? null }));
  return {
    people,
    teams: old.teams ?? [],
    runs: old.runs ?? [],
    solo: old.solo ?? [],
    wallet: old.wallet ?? base.wallet,
    session: old.session ?? null,
    workspace: old.workspace ?? base.workspace,
    schedules: old.schedules ?? [],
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

/**
 * Repair addresses saved before the app talked to a real chain. The sample
 * workspace used to ship short placeholder strings; a build would fail on them,
 * so fill in the matching seed address by person id.
 */
function repairAddresses(value: State): State {
  return {
    ...value,
    people: value.people.map((person) => ({
      ...person,
      teamId: person.teamId ?? null,
      wallet: isCardanoAddress(person.wallet) ? person.wallet : "",
    })),
    solo: (value.solo ?? []).map((payment) => ({
      ...payment,
      wallet: isCardanoAddress(payment.wallet) ? payment.wallet : "",
    })),
    wallet: {
      ...value.wallet,
      address: isCardanoAddress(value.wallet.address) ? value.wallet.address : "",
      activity: value.wallet.activity ?? [],
    },
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (validState(parsed)) {
        return repairAddresses({
          ...parsed,
          teams: parsed.teams ?? [],
          solo: parsed.solo ?? [],
          session: parsed.session ?? null,
          workspace: parsed.workspace ?? emptyState().workspace,
          schedules: parsed.schedules ?? [],
          accounts: parsed.accounts ?? {},
        });
      }
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy);
      if (validState(parsed)) return repairAddresses(migrate(parsed));
    }
  } catch {
    /* fall through to the sample workspace */
  }
  return emptyState();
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

/**
 * The workspace as other people should see it. Sign-in stays in this browser:
 * the backend holds shared payroll data, never someone's session, so opening the
 * workspace elsewhere cannot inherit a login.
 */
function shared(state: State): State {
  return { ...state, session: null };
}

type AppApi = {
  state: State;
  personById: (id: string) => Person | undefined;
  teamById: (id: string | null) => Team | undefined;
  view: (runId: string) => RunView | undefined;
  createRun: (options?: { teamId?: string; scope?: "team" | "company" | "blank"; name?: string }) => string;
  importRun: (rows: ImportRow[], options?: { name?: string }) => string;
  submitRun: (id: string) => void;
  signRun: (id: string, signerId: string, proof?: SignatureProof) => void;
  settleRun: (id: string, tx: Tx) => void;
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
  startWorkspace: (input: { name: string }) => void;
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
  paySolo: (input: { name: string; wallet: string; amount: number; memo: string }, tx: Tx) => string;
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
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable — the app still works in memory */
    }
  }, [state]);

  // The backend is the durable home for the workspace. Open on its copy when it
  // has one; otherwise publish the browser's workspace so another machine can
  // pick it up. A stopped backend never blocks the app.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = (await bonkoApi.getState()) as Partial<State> | null;
        const hasData = Boolean(
          remote &&
            (remote.people?.length || remote.runs?.length || remote.workspace?.setupComplete),
        );
        if (hasData && !cancelled && validState(remote)) {
          const next = repairAddresses({
            ...(remote as State),
            teams: remote.teams ?? [],
            solo: remote.solo ?? [],
            workspace: remote.workspace ?? emptyState().workspace,
            schedules: remote.schedules ?? [],
            accounts: remote.accounts ?? {},
          });
          setState((prev) => ({
            ...next,
            // Sign-in belongs to this browser, not to the shared workspace.
            session: prev.session ?? null,
          }));
        }
      } catch {
        /* offline: the local workspace is the source of truth */
      } finally {
        if (!cancelled) hydrated.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced write-through. Local storage still updates on every change, so a
  // dropped connection loses nothing.
  useEffect(() => {
    if (!hydrated.current) return;
    const timer = window.setTimeout(() => {
      void bonkoApi.putState(shared(state)).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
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
      const badWallet = lines.find((l) => !isCardanoAddress(l.person.wallet));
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

  /**
   * Turn validated CSV rows into one draft run. People already in the directory
   * (matched on wallet) are reused, so importing a sheet twice does not create
   * duplicates. `createRun` is not used here because it snapshots team members;
   * an import defines its own recipient list.
   */
  const importRun = useCallback(
    (rows: ImportRow[], options?: { name?: string }) => {
      const id = uid("r");
      const now = todayDate();
      const tints = ["#d7e3cd", "#dce7df", "#d9e0ec", "#dbe5ec", "#e0ece4"];
      setState((prev) => {
        const people = [...prev.people];
        const lines: Line[] = [];

        for (const row of rows) {
          const wallet = row.wallet.trim();
          const existing = people.find(
            (p) => !p.archived && p.wallet.toLowerCase() === wallet.toLowerCase(),
          );
          let person = existing;

          if (!person) {
            const initials = row.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() ?? "")
              .join("");
            person = {
              id: uid("p"),
              name: row.name.trim(),
              initials,
              role: "Imported",
              kind: "Contractor" as Kind,
              basis: row.basis?.trim() || "Per contribution",
              wallet,
              tint: tints[people.length % tints.length]!,
              defaultAmount: row.amount,
              teamId: null,
            };
            people.push(person);
          }

          lines.push({
            personId: person.id,
            amount: row.amount,
            basis: row.basis?.trim() || person.basis,
            ...(row.note?.trim() ? { note: row.note.trim() } : {}),
          });
        }

        return {
          ...prev,
          people,
          runs: [
            {
              id,
              name: options?.name?.trim() || "Imported recipients",
              period: now.toLocaleString("en-US", { month: "long", year: "numeric" }),
              createdAt: TODAY,
              status: "draft" as RunStatus,
              signatures: [],
              scope: { kind: "blank" as const },
              lines,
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

  const signRun = useCallback((id: string, signerId: string, proof?: SignatureProof) => {
    setState((prev) => {
      const threshold = prev.wallet.policy.threshold;
      return {
        ...prev,
        runs: prev.runs.map((r) => {
          if (r.id !== id) return r;
          if (r.signatures.some((s) => s.signerId === signerId)) return r;
          // One wallet is one approver. Without this, a single key could meet a
          // 2-of-N policy by approving twice under different names.
          if (proof && r.signatures.some((s) => s.proof?.key === proof.key)) return r;
          const signatures: Signature[] = [
            ...r.signatures,
            { signerId, at: new Date().toISOString(), ...(proof ? { proof } : {}) },
          ];
          return {
            ...r,
            signatures,
            status: signatures.length >= threshold ? ("approved" as RunStatus) : r.status,
          };
        }),
      };
    });
  }, []);

  const settleRun = useCallback((id: string, tx: Tx) => {
    setState((prev) => {
      const run = prev.runs.find((r) => r.id === id);
      if (!run || run.status !== "approved") return prev;
      const total = run.lines.reduce((s, l) => s + lineNet(l), 0);
      return {
        ...prev,
        wallet: { ...prev.wallet, balance: round2(prev.wallet.balance - total) },
        runs: prev.runs.map((r) =>
          r.id === id
            ? {
                ...r,
                status: "settled" as RunStatus,
                tx,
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
    (input: { name: string; wallet: string; amount: number; memo: string }, tx: Tx) => {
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
            tx,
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

  const startWorkspace = useCallback((input: { name: string }) => {
    setState((prev) => {
      const base = emptyState();
      return {
        ...base,
        session: prev.session ?? null,
        accounts: prev.accounts ?? {},
        workspace: {
          name: input.name.trim() || "My workspace",
          setupComplete: false,
          createdAt: TODAY,
        },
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
            // Setup does not ask for addresses; a person without one is flagged
            // by the run checks until a real address is added.
            wallet: "",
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
            address: input.wallet?.address?.trim() || prev.wallet.address,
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
      ...emptyState(),
      session: prev.session ?? null,
      accounts: prev.accounts ?? {},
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
      importRun,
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
