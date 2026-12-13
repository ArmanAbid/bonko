import { useMemo, useState } from "react";
import { ArrowRight, Building2, FilePlus2, UsersRound } from "lucide-react";
import { Btn, Modal, Money } from "./kit";
import { money, useApp } from "./store";
import { useChain } from "./chain";
import { navigate } from "./router";

type Scope = { id: string; label: string; note: string; count: number; total: number; teamId?: string };

export function NewRunDialog({
  open,
  onClose,
  teamId,
}: {
  open: boolean;
  onClose: () => void;
  teamId?: string;
}) {
  const { state, createRun } = useApp();
  const { wallet: connected, balanceAda } = useChain();
  const [busy, setBusy] = useState<string | null>(null);

  const scopes = useMemo<Scope[]>(() => {
    const total = (ids: Set<string>) =>
      state.people.filter((p) => ids.has(p.id)).reduce((s, p) => s + p.defaultAmount, 0);
    const active = state.people.filter((p) => !p.archived);
    const everyone = new Set(active.map((p) => p.id));
    const list: Scope[] = [
      {
        id: "company",
        label: "Whole company",
        note: "Everyone in the directory",
        count: active.length,
        total: total(everyone),
      },
    ];
    for (const team of state.teams) {
      const members = active.filter((p) => p.teamId === team.id);
      list.push({
        id: team.id,
        label: `${team.name} only`,
        note: "People on this team",
        count: members.length,
        total: members.reduce((s, p) => s + p.defaultAmount, 0),
        teamId: team.id,
      });
    }
    // Keep the team the user came from at the top.
    if (teamId) list.sort((a, b) => (b.teamId === teamId ? 1 : 0) - (a.teamId === teamId ? 1 : 0));
    return list;
  }, [state.people, state.teams, teamId]);

  const start = (scope: Scope | "blank") => {
    setBusy(scope === "blank" ? "blank" : scope.id);
    const id = createRun(
      scope === "blank"
        ? { scope: "blank" }
        : { scope: scope.teamId ? "team" : "company", teamId: scope.teamId, name: `${scope.label.replace(" only", "")} run` },
    );
    onClose();
    navigate(`/app/runs/${id}`);
    setBusy(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New payment run"
      description="Runs can cover one team or the whole company. Everyone starts at their default pay."
      footer={
        <>
          <Btn size="sm" variant="ghost" icon={<FilePlus2 size={12} />} onClick={() => start("blank")}>
            Start blank
          </Btn>
          <Btn size="sm" onClick={onClose}>
            Cancel
          </Btn>
        </>
      }
    >
      <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
        {scopes.map((scope) => {
          const empty = scope.count === 0;
          return (
            <li key={scope.id}>
              <button
                type="button"
                disabled={empty}
                onClick={() => start(scope)}
                className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  scope.teamId === teamId
                    ? "border-brand/30 bg-mint/25 hover:bg-mint/35"
                    : "border-line bg-white hover:border-ink/20 hover:bg-paper-soft"
                } disabled:cursor-not-allowed disabled:opacity-45`}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper-deep/70 text-ink/58">
                  {scope.teamId ? <UsersRound size={14} /> : <Building2 size={14} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {scope.label}
                  </span>
                  <span className="block text-[11px] text-ink/55">
                    {empty ? "No one on this team yet" : `${scope.count} people · ${money(scope.total)} ADA`}
                  </span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-ink/25" />
              </button>
            </li>
          );
        })}
        <li className="flex items-center gap-2 px-1 pt-1 text-[11px] text-ink/50">
          <Money value={connected && balanceAda ? Number(balanceAda) : state.wallet.balance} className="font-medium text-ink/50" />
          available in the funding wallet
        </li>
      </ul>
      <p className="mt-3 text-[11px] leading-[1.5] text-ink/50">
        Bonus, deduction and line edits happen inside the run. A team run is a snapshot — later
        team changes don&apos;t move people in or out of it.
      </p>
      {busy && <p className="sr-only">Starting run</p>}
    </Modal>
  );
}
