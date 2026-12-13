import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, Check, Play, Plus, Settings2, Trash2, UsersRound } from "lucide-react";
import { Avatar } from "../../components/ui";
import { Btn, Empty, Field, LinkBtn, Modal, Panel } from "../kit";
import { money, useApp } from "../store";
import { NewRunDialog } from "../NewRun";
import { teamStats } from "../analytics";

export function Teams() {
  const { state, addTeam, updatePerson, renameTeam, deleteTeam } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [manageId, setManageId] = useState<string | null>(null);
  const [runTeamId, setRunTeamId] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");
  const [confirmTeamDelete, setConfirmTeamDelete] = useState(false);

  const stats = useMemo(
    () => [...teamStats(state)].sort((a, b) => b.committed - a.committed || b.settled - a.settled),
    [state],
  );
  const committed = stats.reduce((s, t) => s + t.committed, 0);
  const paid = stats.reduce((s, t) => s + t.settled, 0);
  const activePeople = state.people.filter((p) => !p.archived);
  const unassigned = activePeople.filter((p) => !p.teamId);
  const editingTeam = state.teams.find((t) => t.id === settingsId);
  const nameClash = state.teams.some(
    (t) => t.id !== settingsId && t.name.toLowerCase() === teamName.trim().toLowerCase(),
  );
  const existing = state.teams.find(
    (t) => t.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  const managed = stats.find((s) => s.team.id === manageId);

  useEffect(() => {
    if (!open) {
      setName("");
      setPicked([]);
    }
  }, [open]);

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  const create = () => {
    if (name.trim().length < 2) return;
    addTeam(name, picked);
    setOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Teams
          </h1>
          <p className="mt-1.5 text-[12.5px] text-ink/58">
            One team per person for reporting. Moving someone never changes their pay.
          </p>
        </div>
        <Btn
          variant="primary"
          size="sm"
          icon={<Plus size={13} strokeWidth={2.4} />}
          onClick={() => setOpen(true)}
        >
          New team
        </Btn>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Teams", String(stats.length), "How you split the company"],
          ["Committed", `${money(committed)}`, "across open runs"],
          ["Paid to date", `${money(paid)}`, "settled, all teams"],
        ].map(([label, value, note]) => (
          <Panel key={label} className="px-4 py-3.5">
            <p className="text-[11.5px] text-ink/58">{label}</p>
            <p className="font-serif mt-1 text-[26px] leading-none tracking-[-0.02em] text-ink tabular-nums">
              {value}
            </p>
            <p className="mt-1.5 text-[11px] text-ink/50">{note}</p>
          </Panel>
        ))}
      </div>

      {stats.length === 0 ? (
        <Panel>
          <Empty
            title="No teams yet"
            body="Create one for each part of the company — marketing, engineering, ops."
            action={
              <Btn size="sm" variant="primary" onClick={() => setOpen(true)}>
                <Plus size={12} /> New team
              </Btn>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map(({ team, members, committed: teamCommitted, settled }) => {
            const pct = committed ? Math.round((teamCommitted / committed) * 100) : 0;
            return (
              <Panel key={team.id} className="flex min-w-0 flex-col p-4">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: team.tint }} />
                  <h2 className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{team.name}</h2>
                  <span className="ml-auto shrink-0 text-[11px] text-ink/50">
                    {members.length} {members.length === 1 ? "person" : "people"}
                  </span>
                  <button
                    type="button"
                    aria-label={`Settings for ${team.name}`}
                    onClick={() => {
                      setSettingsId(team.id);
                      setTeamName(team.name);
                      setConfirmTeamDelete(false);
                    }}
                    className="-mr-1 shrink-0 rounded p-1 text-ink/25 transition-colors hover:bg-ink/5 hover:text-ink/60"
                  >
                    <Settings2 size={12} />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10.5px] text-ink/55">Committed</p>
                    <p className="font-serif mt-0.5 text-[21px] leading-none tracking-[-0.02em] text-ink tabular-nums">
                      {money(teamCommitted)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10.5px] text-ink/55">Paid to date</p>
                    <p className="mt-0.5 text-[14px] font-medium text-ink/70 tabular-nums">{money(settled)}</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.06]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(teamCommitted > 0 ? 4 : 0, pct)}%`, background: team.tint }}
                    />
                  </div>
                  <span className="w-7 text-right text-[10px] tabular-nums text-ink/50">{pct}%</span>
                </div>

                <div className="mt-3 flex min-w-0 items-center gap-1.5 border-t border-line/70 pt-3">
                  {members.length === 0 ? (
                    <span className="text-[11.5px] text-ink/50">No one yet</span>
                  ) : (
                    <>
                      {members.slice(0, 4).map((p) => (
                        <Avatar key={p.id} initials={p.initials} tint={p.tint} size={22} />
                      ))}
                      <span className="ml-1 min-w-0 truncate text-[11px] text-ink/55">
                        {members.length > 4
                          ? `+${members.length - 4}`
                          : members.map((p) => p.name.split(" ")[0]).join(", ")}
                      </span>
                    </>
                  )}
                  <div className="ml-auto flex items-center gap-1">
                    <Btn
                      size="sm"
                      variant="ghost"
                      onClick={() => setManageId(team.id)}
                      icon={<Plus size={11} />}
                    >
                      {members.length ? "People" : "Add"}
                    </Btn>
                    <Btn
                      size="sm"
                      variant="quiet"
                      disabled={members.length === 0}
                      onClick={() => setRunTeamId(team.id)}
                      icon={<Play size={10} />}
                    >
                      Run
                    </Btn>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {unassigned.length > 0 && (
        <Panel className="flex flex-wrap items-center gap-3 px-4 py-3">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink/[0.05] text-ink/55">
            <UsersRound size={13} />
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-ink">
              {unassigned.length} {unassigned.length === 1 ? "person is" : "people are"} not in a team
            </p>
            <p className="mt-0.5 text-[11.5px] text-ink/58">
              {unassigned.map((p) => p.name).join(", ")}
            </p>
          </div>
          <LinkBtn href="#/app/people" size="sm" className="ml-auto">
            Assign
          </LinkBtn>
        </Panel>
      )}

      <Panel className="px-4 py-3">
        <p className="text-[11.5px] leading-[1.6] text-ink/58">
          <span className="font-semibold text-ink/70">Can someone be on two teams?</span> No — each
          person has one home team, so pay and headcount never double-count. Cross-team work is
          still fine: it lives on the run line (basis, reference, bonus), and moving someone to a
          new team just regroups their history.
        </p>
      </Panel>

      <NewRunDialog
        open={runTeamId !== null}
        onClose={() => setRunTeamId(null)}
        teamId={runTeamId ?? undefined}
      />

      {/* settings */}
      <Modal
        open={Boolean(editingTeam)}
        onClose={() => {
          setSettingsId(null);
          setConfirmTeamDelete(false);
        }}
        title={editingTeam ? `${editingTeam.name} settings` : "Team settings"}
        description="Rename the team, or delete it. Nobody's pay changes."
        footer={
          confirmTeamDelete ? (
            <>
              <Btn size="sm" variant="ghost" className="mr-auto" onClick={() => setConfirmTeamDelete(false)}>
                Keep team
              </Btn>
              <Btn
                size="sm"
                variant="danger"
                onClick={() => {
                  if (editingTeam) deleteTeam(editingTeam.id);
                  setSettingsId(null);
                  setConfirmTeamDelete(false);
                }}
              >
                Delete team
              </Btn>
            </>
          ) : (
            <>
              <Btn
                size="sm"
                variant="ghost"
                className="mr-auto text-[#9a3b2f] hover:bg-[#9a3b2f]/8"
                icon={<Trash2 size={11} />}
                onClick={() => setConfirmTeamDelete(true)}
              >
                Delete
              </Btn>
              <Btn size="sm" onClick={() => setSettingsId(null)}>
                Cancel
              </Btn>
              <Btn
                size="sm"
                variant="primary"
                disabled={
                  teamName.trim().length < 2 ||
                  nameClash ||
                  teamName.trim() === editingTeam?.name
                }
                onClick={() => {
                  if (editingTeam && renameTeam(editingTeam.id, teamName)) setSettingsId(null);
                }}
              >
                Save name
              </Btn>
            </>
          )
        }
      >
        {confirmTeamDelete ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[#9a3b2f]/25 bg-[#9a3b2f]/5 px-3 py-3">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[#9a3b2f]" />
            <p className="text-[12px] leading-[1.6] text-ink/60">
              <span className="font-semibold text-ink">Delete {editingTeam?.name}?</span>{" "}
              {managedMembersLabel(state.people, editingTeam?.id ?? "")} They move to No team. Past
              runs keep their lines, so totals stay the same.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <Field
              label="Team name"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              hint={
                nameClash
                  ? "Another team already uses that name."
                  : "Team names are unique per workspace."
              }
            />
            <p className="text-[11.5px] leading-[1.6] text-ink/55">
              Deleting a team doesn&apos;t delete people or payments. Members simply become
              unassigned and can join another team.
            </p>
          </div>
        )}
      </Modal>

      {/* create */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New team"
        description="Name it, then pick who belongs. You can change this any time."
        footer={
          <>
            <Btn size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Btn>
            <Btn size="sm" variant="primary" disabled={name.trim().length < 2} onClick={create}>
              {existing ? "Move into team" : "Create team"}
              {picked.length ? ` · ${picked.length}` : ""}
            </Btn>
          </>
        }
      >
        <Field
          label="Team name"
          placeholder="Marketing"
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint={existing ? `${existing.name} already exists — this adds people to it.` : "Names are unique per workspace."}
        />
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[12px] font-medium text-ink/60">People</span>
            <span className="text-[11px] text-ink/50">
              {picked.length} selected
              {unassigned.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPicked(unassigned.map((p) => p.id))}
                  className="ml-2 font-semibold text-brand hover:underline"
                >
                  Pick unassigned
                </button>
              )}
            </span>
          </div>
          <PeoplePicker
            people={activePeople}
            teams={state.teams}
            selected={picked}
            onToggle={toggle}
          />
          <p className="mt-2 text-[11px] text-ink/50">
            Anyone in another team moves here. Their pay history stays put.
          </p>
        </div>
      </Modal>

      {/* manage */}
      <Modal
        open={Boolean(managed)}
        onClose={() => setManageId(null)}
        title={managed ? `${managed.team.name} — people` : "People"}
        description="Check someone to add them, uncheck to remove. One team per person."
        footer={
          <Btn size="sm" variant="primary" onClick={() => setManageId(null)}>
            Done
          </Btn>
        }
      >
        {managed && (
          <>
            <PeoplePicker
              people={activePeople}
              teams={state.teams}
              selected={managed.members.map((m) => m.id)}
              currentTeamId={managed.team.id}
              onToggle={(id) => {
                const member = managed.members.some((m) => m.id === id);
                updatePerson(id, { teamId: member ? null : managed.team.id });
              }}
            />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink/55">
              <Check size={11} className="text-brand" />
              {managed.members.length} on {managed.team.name} ·{" "}
              <LinkBtn href="#/app/people" variant="quiet" size="sm" className="px-1">
                Edit pay <ArrowUpRight size={10} />
              </LinkBtn>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

function PeoplePicker({
  people,
  teams,
  selected,
  currentTeamId,
  onToggle,
}: {
  people: { id: string; name: string; role: string; initials: string; tint: string; teamId: string | null }[];
  teams: { id: string; name: string; tint: string }[];
  selected: string[];
  currentTeamId?: string;
  onToggle: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = people.filter((p) => {
    const q = query.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="mb-2 flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5">
        <UsersRound size={12} className="text-ink/30" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find someone"
          aria-label="Find someone"
          className="w-full bg-transparent text-[12px] text-ink placeholder:text-ink/50 focus:outline-none"
        />
      </div>
      <ul className="max-h-[280px] divide-y divide-line/60 overflow-y-auto rounded-lg border border-line">
        {rows.length === 0 && (
          <li className="px-3 py-5 text-center text-[12px] text-ink/55">No one matches.</li>
        )}
        {rows.map((p) => {
          const checked = selected.includes(p.id);
          const elsewhere = p.teamId && p.teamId !== currentTeamId
            ? teams.find((t) => t.id === p.teamId)
            : undefined;
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onToggle(p.id)}
                aria-pressed={checked}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-paper-deep/50"
              >
                <span
                  className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                    checked ? "border-brand bg-brand text-white" : "border-ink/20 bg-white"
                  }`}
                >
                  {checked && <Check size={9} strokeWidth={3.5} />}
                </span>
                <Avatar initials={p.initials} tint={p.tint} size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-[11px] text-ink/55">{p.role}</span>
                </span>
                {elsewhere && (
                  <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-ink/50">
                    <span className="size-1.5 rounded-full" style={{ background: elsewhere.tint }} />
                    {elsewhere.name}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}


function managedMembersLabel(people: { teamId: string | null; archived?: boolean }[], teamId: string) {
  const count = people.filter((p) => p.teamId === teamId && !p.archived).length;
  if (count === 0) return "It has no members.";
  return `${count} ${count === 1 ? "person moves" : "people move"} out of it.`;
}
