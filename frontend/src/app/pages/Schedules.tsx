import { useMemo, useState } from "react";
import {
  CalendarClock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  UsersRound,
} from "lucide-react";
import { Btn, Empty, Field, Modal, Panel, PanelHead, Select } from "../kit";
import {
  CADENCE_LABEL,
  advanceDate,
  money,
  scopeLabel,
  scopeMembers,
  todayDate,
  useApp,
  type Cadence,
  type RunScope,
  type Schedule,
} from "../store";
import { navigate } from "../router";

const cadenceOptions = (Object.keys(CADENCE_LABEL) as Cadence[]).map((value) => ({
  value,
  label: CADENCE_LABEL[value],
}));

const dayDiff = (iso: string) =>
  Math.round(
    (new Date(`${iso}T09:00:00`).getTime() - todayDate().getTime()) / 86_400_000,
  );

function dueLabel(iso: string) {
  const d = dayDiff(iso);
  if (d < 0) return `${Math.abs(d)} ${Math.abs(d) === 1 ? "day" : "days"} overdue`;
  if (d === 0) return "Due today";
  if (d === 1) return "Tomorrow";
  if (d < 45) return `in ${d} days`;
  return new Date(`${iso}T09:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const prettyDate = (iso: string) =>
  new Date(`${iso}T09:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const nextFirst = () => {
  const d = todayDate();
  d.setMonth(d.getMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
};

export function Schedules() {
  const { state, addSchedule, updateSchedule, deleteSchedule, runScheduleNow } = useApp();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Schedule | null>(null);
  const [form, setForm] = useState({
    name: "Monthly payroll",
    scope: "company" as string,
    cadence: "monthly" as Cadence,
    nextDate: nextFirst(),
  });

  const schedules = useMemo(
    () =>
      [...(state.schedules ?? [])].sort((a, b) =>
        a.active === b.active ? a.nextDate.localeCompare(b.nextDate) : a.active ? -1 : 1,
      ),
    [state.schedules],
  );

  const toScope = (value: string): RunScope =>
    value === "company" ? { kind: "company" } : { kind: "team", teamId: value };

  const scopeValue = (scope: RunScope) =>
    scope.kind === "team" && scope.teamId ? scope.teamId : "company";

  const amountFor = (scope: RunScope) =>
    scopeMembers(state, scope).reduce((s, p) => s + p.defaultAmount, 0);

  const active = schedules.filter((s) => s.active);
  const next = active[0];
  const dueSoon = active.filter((s) => dayDiff(s.nextDate) <= 30);
  const pipeline = dueSoon.reduce((s, sc) => s + amountFor(sc.scope), 0);

  const startNew = () => {
    setEditing(null);
    setForm({
      name: "Monthly payroll",
      scope: "company",
      cadence: "monthly",
      nextDate: nextFirst(),
    });
    setOpen(true);
  };

  const startEdit = (schedule: Schedule) => {
    setEditing(schedule);
    setForm({
      name: schedule.name,
      scope: scopeValue(schedule.scope),
      cadence: schedule.cadence,
      nextDate: schedule.nextDate,
    });
    setOpen(true);
  };

  const save = () => {
    if (form.name.trim().length < 2) return;
    if (editing) {
      updateSchedule(editing.id, {
        name: form.name.trim(),
        scope: toScope(form.scope),
        cadence: form.cadence,
        nextDate: form.nextDate,
      });
    } else {
      addSchedule({
        name: form.name,
        scope: toScope(form.scope),
        cadence: form.cadence,
        nextDate: form.nextDate,
      });
    }
    setOpen(false);
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Schedules
          </h1>
          <p className="mt-1.5 text-[12.5px] text-ink/58">
            Recurring runs. A draft appears when it&apos;s due — you still approve every payment.
          </p>
        </div>
        <Btn variant="primary" size="sm" icon={<Plus size={13} strokeWidth={2.4} />} onClick={startNew}>
          New schedule
        </Btn>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Panel className="px-4 py-3.5">
          <p className="text-[11.5px] text-ink/58">Active schedules</p>
          <p className="font-serif mt-1 text-[26px] leading-none tracking-[-0.02em] text-ink tabular-nums">
            {active.length}
          </p>
          <p className="mt-1.5 text-[11px] text-ink/50">
            {schedules.length - active.length} paused
          </p>
        </Panel>
        <Panel className="px-4 py-3.5">
          <p className="text-[11.5px] text-ink/58">Next draft</p>
          <p className="font-serif mt-1 text-[26px] leading-none tracking-[-0.02em] text-ink">
            {next ? dueLabel(next.nextDate) : "—"}
          </p>
          <p className="mt-1.5 truncate text-[11px] text-ink/50">
            {next ? `${next.name} · ${prettyDate(next.nextDate)}` : "Nothing scheduled"}
          </p>
        </Panel>
        <Panel className="px-4 py-3.5">
          <p className="text-[11.5px] text-ink/58">Next 30 days</p>
          <p className="font-serif mt-1 text-[26px] leading-none tracking-[-0.02em] text-ink tabular-nums">
            {money(pipeline)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink/50">ADA at default pay</p>
        </Panel>
      </div>

      <Panel className="overflow-hidden">
        <PanelHead
          title="Recurring runs"
          meta={`${schedules.length} total · drafts only, never auto-pay`}
        />
        {schedules.length === 0 ? (
          <Empty
            title="No schedules yet"
            body="Set up monthly payroll or a team retainer once, and stop rebuilding the same run."
            action={
              <Btn size="sm" variant="primary" onClick={startNew}>
                <Plus size={12} /> New schedule
              </Btn>
            }
          />
        ) : (
          <ul className="divide-y divide-line/60">
            {schedules.map((schedule) => {
              const members = scopeMembers(state, schedule.scope);
              const total = amountFor(schedule.scope);
              const due = dayDiff(schedule.nextDate);
              return (
                <li
                  key={schedule.id}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 transition-colors ${
                    schedule.active ? "hover:bg-paper-deep/25" : "bg-paper-soft/60"
                  }`}
                >
                  <span
                    className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                      schedule.active ? "bg-mint/50 text-brand" : "bg-ink/[0.05] text-ink/50"
                    }`}
                  >
                    <CalendarClock size={15} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[13px] font-semibold text-ink">
                        {schedule.name}
                      </p>
                      {!schedule.active && (
                        <span className="rounded bg-ink/[0.06] px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-ink/58 uppercase">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-ink/55">
                      {scopeLabel(schedule.scope, state.teams)} · {CADENCE_LABEL[schedule.cadence]} ·{" "}
                      {members.length} {members.length === 1 ? "person" : "people"} ·{" "}
                      {money(total)} ADA
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-medium text-ink/60">{prettyDate(schedule.nextDate)}</p>
                    <p
                      className={`text-[10.5px] ${
                        schedule.active && due < 0
                          ? "font-semibold text-[#8a6420]"
                          : due <= 1 && schedule.active
                            ? "font-semibold text-brand"
                            : "text-ink/50"
                      }`}
                    >
                      {schedule.active ? dueLabel(schedule.nextDate) : "Paused"}
                    </p>
                  </div>

                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    <Btn
                      size="sm"
                      variant="quiet"
                      aria-label={`${schedule.active ? "Pause" : "Resume"} ${schedule.name}`}
                      title={schedule.active ? "Pause schedule" : "Resume schedule"}
                      onClick={() => updateSchedule(schedule.id, { active: !schedule.active })}
                      icon={schedule.active ? <Pause size={11} /> : <RotateCcw size={11} />}
                    />
                    <Btn
                      size="sm"
                      variant="quiet"
                      aria-label={`Edit ${schedule.name}`}
                      onClick={() => startEdit(schedule)}
                      icon={<Pencil size={11} />}
                    />
                    <Btn
                      size="sm"
                      variant="quiet"
                      aria-label={`Create draft now from ${schedule.name}`}
                      title={members.length === 0 ? "Add people to this scope first" : undefined}
                      disabled={members.length === 0}
                      onClick={() => {
                        const id = runScheduleNow(schedule.id);
                        if (id) navigate(`/app/runs/${id}`);
                      }}
                      icon={<Play size={10} />}
                    >
                      Run now
                    </Btn>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t border-line/70 px-4 py-3">
          <p className="text-[11px] leading-[1.6] text-ink/55">
            <span className="font-semibold text-ink/65">How it fires.</span> When a date passes, the
            next time you open the workspace the draft is created with current team members and their
            default pay — then the schedule moves to the next date. Nothing is signed or settled
            automatically.
          </p>
        </div>
      </Panel>

      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        title={editing ? "Edit schedule" : "New schedule"}
        description="Pick who it covers and how often. You can pause it any time."
        footer={
          <>
            {editing && confirmDelete?.id !== editing.id && (
              <Btn
                size="sm"
                variant="danger"
                className="mr-auto"
                icon={<Trash2 size={11} />}
                onClick={() => setConfirmDelete(editing)}
              >
                Delete
              </Btn>
            )}
            {editing && confirmDelete?.id === editing.id ? (
              <>
                <Btn size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                  Keep it
                </Btn>
                <Btn
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    deleteSchedule(editing.id);
                    setConfirmDelete(null);
                    setOpen(false);
                    setEditing(null);
                  }}
                >
                  Delete schedule
                </Btn>
              </>
            ) : (
              <>
                <Btn size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Btn>
                <Btn
                  size="sm"
                  variant="primary"
                  disabled={form.name.trim().length < 2}
                  onClick={save}
                >
                  {editing ? "Save schedule" : "Create schedule"}
                </Btn>
              </>
            )}
          </>
        }
      >
        {editing && confirmDelete?.id === editing.id ? (
          <p className="text-[12.5px] leading-[1.6] text-ink/55">
            <span className="font-semibold text-ink">Delete {editing.name}?</span> Runs already
            created from it stay exactly as they are. No more drafts will appear.
          </p>
        ) : (
          <div className="space-y-3">
            <Field
              label="Name"
              placeholder="Monthly payroll"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Covers"
                value={form.scope}
                onChange={(v) => setForm({ ...form, scope: v })}
                options={[
                  { value: "company", label: "Whole company" },
                  ...state.teams.map((t) => ({ value: t.id, label: `${t.name} only` })),
                ]}
              />
              <Select
                label="Repeats"
                value={form.cadence}
                onChange={(v) => setForm({ ...form, cadence: v as Cadence })}
                options={cadenceOptions}
              />
            </div>
            <Field
              label="Next draft"
              type="date"
              value={form.nextDate}
              onChange={(e) => setForm({ ...form, nextDate: e.target.value })}
            />

            <div className="rounded-lg border border-line bg-paper-soft px-3 py-2.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="flex items-center gap-1.5 text-ink/58">
                  <UsersRound size={11} />
                  {scopeLabel(toScope(form.scope), state.teams)}
                </span>
                <span className="text-ink/55">
                  {scopeMembers(state, toScope(form.scope)).length} people
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between border-t border-line/70 pt-1.5 text-[11.5px]">
                <span className="text-ink/58">Each draft</span>
                <span className="font-semibold tabular-nums text-ink">
                  {money(amountFor(toScope(form.scope)))} ADA
                </span>
              </div>
              {form.nextDate && (
                <p className="mt-1.5 text-[10.5px] text-ink/50">
                  Then {prettyDate(advanceDate(form.nextDate, form.cadence))}
                  {form.cadence === "monthly" ? " and monthly" : ""} · editable later
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
