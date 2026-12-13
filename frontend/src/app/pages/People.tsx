import { useMemo, useState } from "react";
import { Archive, ChevronDown, Pencil, Plus, RotateCcw, Search, UsersRound } from "lucide-react";
import { Avatar } from "../../components/ui";
import { Btn, Empty, Field, Modal, Money, Panel, PanelHead, Select } from "../kit";
import { isCardanoAddress, useApp, type Kind, type Person } from "../store";

const kinds: Kind[] = ["Employee", "Contractor", "Contributor"];

type Form = {
  name: string;
  role: string;
  kind: Kind;
  basis: string;
  wallet: string;
  amount: string;
  teamId: string;
};

const emptyForm = (teamId = ""): Form => ({
  name: "",
  role: "",
  kind: "Contractor",
  basis: "Milestone",
  wallet: "",
  amount: "",
  teamId,
});

export function People() {
  const { state, addPerson, updatePerson, archivePerson, restorePerson } = useApp();
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState<"all" | string>("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [form, setForm] = useState<Form>(emptyForm());
  const [archiving, setArchiving] = useState<Person | null>(null);

  const active = useMemo(() => state.people.filter((p) => !p.archived), [state.people]);
  const archived = useMemo(() => state.people.filter((p) => p.archived), [state.people]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return active.filter(
      (p) =>
        (team === "all" || p.teamId === team) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q) ||
          p.basis.toLowerCase().includes(q)),
    );
  }, [active, query, team]);

  const counts = useMemo(
    () => ({
      all: active.length,
      Employee: active.filter((p) => p.kind === "Employee").length,
      Contractor: active.filter((p) => p.kind === "Contractor").length,
      Contributor: active.filter((p) => p.kind === "Contributor").length,
    }),
    [active],
  );

  const valid =
    form.name.trim().length > 1 &&
    isCardanoAddress(form.wallet.trim()) &&
    Number(form.amount) >= 0;

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm(state.teams[0]?.id ?? ""));
    setOpen(true);
  };

  const openEdit = (person: Person) => {
    setEditing(person);
    setForm({
      name: person.name,
      role: person.role,
      kind: person.kind,
      basis: person.basis,
      wallet: person.wallet,
      amount: String(person.defaultAmount),
      teamId: person.teamId ?? "",
    });
    setOpen(true);
  };

  const submit = () => {
    if (!valid) return;
    const payload = {
      name: form.name.trim(),
      role: form.role.trim() || "Contributor",
      kind: form.kind,
      basis: form.basis.trim() || "Per contribution",
      wallet: form.wallet.trim(),
      defaultAmount: Number(form.amount) || 0,
      teamId: form.teamId || null,
    };
    if (editing) updatePerson(editing.id, payload);
    else addPerson(payload);
    setOpen(false);
    setEditing(null);
    setForm(emptyForm(state.teams[0]?.id ?? ""));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            People
          </h1>
          <p className="mt-1.5 text-[12.5px] text-ink/58">
            One record per person. Pay, team and wallet stay editable.
          </p>
        </div>
        <Btn variant="primary" size="sm" icon={<Plus size={13} strokeWidth={2.4} />} onClick={openAdd}>
          Add person
        </Btn>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["On payroll", counts.Employee, "Fixed monthly, on a schedule"],
          ["Contractors", counts.Contractor, "Milestones, retainers, invoices"],
          ["Contributors", counts.Contributor, "Per contribution, for as long as it lasts"],
        ].map(([label, value, note]) => (
          <Panel key={String(label)} className="p-4">
            <p className="text-[11.5px] text-ink/58">{label}</p>
            <p className="font-serif mt-1 text-[28px] leading-none tracking-[-0.02em] text-ink">
              {value}
            </p>
            <p className="mt-1.5 text-[11px] leading-[1.4] text-ink/50">{note}</p>
          </Panel>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/80 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setTeam("all")}
              className={`h-7 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                team === "all" ? "bg-brand text-white" : "text-ink/55 hover:bg-ink/[0.05] hover:text-ink"
              }`}
            >
              Everyone
            </button>
            {state.teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTeam(t.id)}
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                  team === t.id ? "bg-brand text-white" : "text-ink/55 hover:bg-ink/[0.05] hover:text-ink"
                }`}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: team === t.id ? "white" : t.tint }}
                />
                {t.name}
              </button>
            ))}
          </div>
          <div className="ml-auto flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5">
            <Search size={13} className="text-ink/30" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people"
              aria-label="Search people"
              className="w-[120px] bg-transparent text-[12px] text-ink placeholder:text-ink/50 focus:outline-none"
            />
          </div>
        </div>

        {rows.length === 0 ? (
          active.length === 0 ? (
            <Empty
              title="No people yet"
              body="Add the people you pay. Each one keeps a wallet and a default amount, so runs are a review instead of a rebuild."
              action={
                <Btn size="sm" variant="primary" onClick={openAdd}>
                  <Plus size={12} /> Add your first person
                </Btn>
              }
            />
          ) : (
            <Empty
              title="No one matches"
              body="Try a different team or clear the search."
              action={
                <Btn size="sm" onClick={() => { setQuery(""); setTeam("all"); }}>
                  <UsersRound size={12} /> Show everyone
                </Btn>
              }
            />
          )
        ) : (
          <>
          <ul className="divide-y divide-line/60 md:hidden">
            {rows.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 px-4 py-3">
                <Avatar initials={p.initials} tint={p.tint} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink">{p.name}</p>
                  <p className="truncate text-[11.5px] text-ink/58">
                    {p.role} · {p.basis}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="relative inline-flex items-center">
                      <select
                        aria-label={`Team for ${p.name}`}
                        value={p.teamId ?? ""}
                        onChange={(e) => updatePerson(p.id, { teamId: e.target.value || null })}
                        className="h-7 appearance-none rounded-md border border-line bg-paper-soft pr-6 pl-2 text-[11px] text-ink/60 focus:border-accent focus:bg-white focus:outline-none"
                      >
                        <option value="">No team</option>
                        {state.teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={11}
                        className="pointer-events-none absolute right-1.5 text-ink/30"
                      />
                    </span>
                    <span className="text-[12px] font-medium text-ink">
                      <Money value={p.defaultAmount} />
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="rounded px-1.5 py-1 text-[11px] font-medium text-ink/58 transition-colors hover:bg-ink/5 hover:text-ink"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiving(p)}
                    className="rounded px-1.5 py-1 text-[11px] text-ink/50 transition-colors hover:bg-ink/5 hover:text-[#9a3b2f]"
                  >
                    Archive
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/70 text-[11px] text-ink/55">
                  <th className="px-4 py-2.5 font-medium">Person</th>
                  <th className="px-3 py-2.5 font-medium">Team</th>
                  <th className="px-3 py-2.5 font-medium">Kind</th>
                  <th className="hidden px-3 py-2.5 font-medium md:table-cell">Wallet</th>
                  <th className="px-3 py-2.5 text-right font-medium">Default pay</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-b border-line/50 last:border-0 hover:bg-paper-deep/30">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar initials={p.initials} tint={p.tint} size={28} />
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-semibold text-ink">{p.name}</p>
                          <p className="truncate text-[11px] text-ink/55">
                            {p.role} · {p.basis}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="relative inline-flex items-center">
                        <select
                          aria-label={`Team for ${p.name}`}
                          value={p.teamId ?? ""}
                          onChange={(e) => updatePerson(p.id, { teamId: e.target.value || null })}
                          className="h-7 w-[112px] appearance-none rounded-md border border-transparent bg-transparent pr-5 pl-1.5 text-[11.5px] text-ink/60 transition-colors hover:border-line focus:border-accent focus:bg-white focus:outline-none"
                        >
                          <option value="">No team</option>
                          {state.teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={11}
                          className="pointer-events-none absolute right-1 text-ink/30"
                        />
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-[11px] font-medium text-ink/55">
                        {p.kind}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2.5 md:table-cell">
                      <span className="font-mono text-[10.5px] text-ink/55">{p.wallet}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="inline-flex items-center justify-end">
                        <Money value={p.defaultAmount} className="text-[12px] font-medium text-ink" />
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.name}`}
                          className="rounded p-1 text-ink/25 transition-colors hover:bg-ink/5 hover:text-ink/60"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setArchiving(p)}
                          aria-label={`Remove ${p.name} from the directory`}
                          className="rounded p-1 text-ink/20 transition-colors hover:bg-ink/5 hover:text-[#9a3b2f]"
                        >
                          <Archive size={12} />
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>

      {archived.length > 0 && (
        <Panel className="overflow-hidden">
          <PanelHead
            title="Archived people"
            meta={`${archived.length} kept for past runs`}
          />
          <ul className="divide-y divide-line/60">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <Avatar initials={p.initials} tint={p.tint} size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-ink/60">{p.name}</p>
                  <p className="truncate text-[11px] text-ink/50">
                    {p.role} · past runs still add up
                  </p>
                </div>
                <Btn
                  size="sm"
                  variant="quiet"
                  icon={<RotateCcw size={11} />}
                  onClick={() => restorePerson(p.id)}
                >
                  Restore
                </Btn>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <p className="text-[11.5px] leading-[1.5] text-ink/50">
        Bonko pays people — it doesn&apos;t decide how they should be taxed or employed. Kind is a
        label for your own reporting, not a rule. Teams group people for reporting; a person can
        move team at any time. Removing someone hides them from new runs but keeps their history.
      </p>

      <Modal
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        title={archiving ? `Remove ${archiving.name}?` : "Remove person"}
        description="They leave the directory and stop appearing in new runs."
        footer={
          <>
            <Btn size="sm" onClick={() => setArchiving(null)}>
              Cancel
            </Btn>
            <Btn
              size="sm"
              variant="danger"
              onClick={() => {
                if (archiving) archivePerson(archiving.id);
                setArchiving(null);
              }}
            >
              Remove from directory
            </Btn>
          </>
        }
      >
        <p className="text-[12.5px] leading-[1.6] text-ink/55">
          Runs they&apos;re already part of keep their line, so past totals and receipts stay
          accurate. You can restore them at any time from the Archived list.
        </p>
      </Modal>

      <Modal
        open={open}
        onClose={() => { setOpen(false); setEditing(null); }}
        title={editing ? "Edit person" : "Add a person"}
        description={
          editing
            ? "Change their pay, team or wallet. Next runs pick up the new default."
            : "A name, a wallet, and how they get paid. You can change any of it later."
        }
        footer={
          <>
            <Btn size="sm" onClick={() => { setOpen(false); setEditing(null); }}>
              Cancel
            </Btn>
            <Btn size="sm" variant="primary" disabled={!valid} onClick={submit}>
              {editing ? "Save changes" : "Add person"}
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Full name"
              placeholder="Sam Whitfield"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Field
              label="Role"
              placeholder="Frontend engineer"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Team"
              value={form.teamId}
              onChange={(v) => setForm({ ...form, teamId: v })}
              options={[
                { value: "", label: "No team" },
                ...state.teams.map((t) => ({ value: t.id, label: t.name })),
              ]}
            />
            <Select
              label="Kind"
              value={form.kind}
              onChange={(v) => setForm({ ...form, kind: v as Kind })}
              options={kinds.map((k) => ({ value: k, label: k }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Pay basis"
              placeholder="Fixed monthly"
              value={form.basis}
              onChange={(e) => setForm({ ...form, basis: e.target.value })}
            />
            <Field
              label="Default amount (ADA)"
              inputMode="decimal"
              placeholder="2400"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </div>
          <Field
            label="Cardano wallet"
            placeholder="addr_test1…"
            value={form.wallet}
            onChange={(e) => setForm({ ...form, wallet: e.target.value })}
            hint="A Cardano testnet or mainnet address. The app checks it again before paying."
          />
          <p className="text-[11px] text-ink/50">
            Changing the default updates future runs. Amounts already in a run are edited there.
          </p>
        </div>
      </Modal>
    </div>
  );
}
