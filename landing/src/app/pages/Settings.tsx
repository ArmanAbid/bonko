import { useState } from "react";
import { Check, KeyRound, LogOut, RotateCcw, ShieldCheck, UserRound, X } from "lucide-react";
import { Avatar } from "../../components/ui";
import { Btn, Field, Modal, Panel, PanelHead, Select } from "../kit";
import { longDate, policyLabel, useApp } from "../store";
import { navigate } from "../router";

export function Settings() {
  const { state, updateWorkspace, setPolicy, addSigner, removeSigner, signOut, reset } = useApp();
  const session = state.session;
  const workspace = state.workspace;
  const [name, setName] = useState(workspace?.name ?? "");
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const dirty = name.trim() !== (workspace?.name ?? "") && name.trim().length > 1;
  const signerCandidates = state.people.filter(
    (person) =>
      !person.archived &&
      !state.wallet.policy.signers.some((signer) => signer.name === person.name),
  );

  const save = () => {
    if (!dirty) return;
    updateWorkspace({ name: name.trim() });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
          Settings
        </h1>
        <p className="mt-1.5 text-[12.5px] text-ink/58">
          Workspace name, approval policy and the account you&apos;re signed in with.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHead title="Workspace" meta="Shown in the sidebar and receipts" />
          <div className="space-y-3 p-4">
            <Field
              label="Workspace name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
              hint={
                workspace?.createdAt
                  ? `Created ${longDate(workspace.createdAt)} · preview data, stored in this browser`
                  : "Preview data, stored in this browser"
              }
            />
            <div className="flex items-center gap-2">
              <Btn size="sm" variant="primary" disabled={!dirty} onClick={save}>
                Save name
              </Btn>
              {saved && (
                <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-brand">
                  <Check size={11} strokeWidth={3} /> Saved
                </span>
              )}
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title="Approval policy"
            meta={policyLabel(state.wallet.policy)}
            action={
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/58">
                <ShieldCheck size={12} /> Enforced
              </span>
            }
          />
          <div className="p-4">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-paper-soft p-0.5">
              {[
                { key: "single" as const, label: "Single key", hint: "One signer" },
                { key: "multi" as const, label: "Multisig", hint: "2–3 keys" },
              ].map((option) => {
                const active =
                  option.key === "single"
                    ? state.wallet.policy.signers.length <= 1
                    : state.wallet.policy.signers.length > 1;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => {
                      if (active) return;
                      if (option.key === "single") {
                        setPolicy({
                          signers: [state.wallet.policy.signers[0]],
                          threshold: 1,
                        });
                      } else {
                        const me = state.wallet.policy.signers[0];
                        const extra =
                          state.people.find(
                            (person) =>
                              !person.archived && person.name !== me?.name,
                          ) ?? null;
                        const second = extra
                          ? {
                              id: `s-${extra.id}`,
                              name: extra.name,
                              role: extra.role,
                              initials: extra.initials,
                              tint: extra.tint,
                            }
                          : { ...me, id: `${me.id}-b`, name: "Second signer", role: "Approver" };
                        setPolicy({ signers: [me, second], threshold: 2 });
                      }
                    }}
                    aria-pressed={active}
                    className={`flex flex-col items-center rounded-md px-2 py-1.5 transition-colors ${
                      active
                        ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.08)]"
                        : "text-ink/58 hover:text-ink/70"
                    }`}
                  >
                    <span className="text-[11.5px] font-semibold">{option.label}</span>
                    <span className="text-[9.5px] text-ink/50">{option.hint}</span>
                  </button>
                );
              })}
            </div>

            <ul className="mt-3 divide-y divide-line/60 rounded-lg border border-line">
              {state.wallet.policy.signers.map((signer) => (
                <li key={signer.id} className="flex items-center gap-2.5 px-3 py-2">
                  <Avatar initials={signer.initials} tint={signer.tint} size={24} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-ink">{signer.name}</p>
                    <p className="text-[10.5px] text-ink/55">{signer.role}</p>
                  </div>
                  {state.wallet.policy.signers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSigner(signer.id)}
                      aria-label={`Remove ${signer.name} as a signer`}
                      title={
                        state.wallet.policy.signers.length === 2
                          ? "Remove — this becomes a single-key wallet"
                          : "Remove signer"
                      }
                      className="rounded-md p-1 text-ink/25 transition-colors hover:bg-ink/5 hover:text-ink/60"
                    >
                      <X size={12} />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            {state.wallet.policy.signers.length < 3 &&
              (signerCandidates.length > 0 ? (
                <div className="mt-2">
                  <Select
                    label="Add a signer"
                    value=""
                    onChange={(v) => {
                      const person = state.people.find((p) => p.id === v);
                      if (person) addSigner({ name: person.name, role: person.role });
                    }}
                    options={[
                      { value: "", label: "Pick a person…" },
                      ...signerCandidates.map((person) => ({
                        value: person.id,
                        label: `${person.name} · ${person.role}`,
                      })),
                    ]}
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-[1.5] text-ink/50">
                  Everyone in the directory already holds a key. Add people in People to invite
                  more signers.
                </p>
              ))}

            {state.wallet.policy.signers.length > 1 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-ink/60">Signatures required</span>
                <div className="flex items-center gap-0.5 rounded-lg border border-line bg-paper-soft p-0.5">
                  {Array.from({ length: state.wallet.policy.signers.length - 1 }, (_, i) => i + 2).map(
                    (n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setPolicy({ threshold: n })}
                        aria-pressed={state.wallet.policy.threshold === n}
                        className={`h-8 rounded-md px-2.5 text-[11.5px] font-semibold transition-colors ${
                          state.wallet.policy.threshold === n
                            ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.08)]"
                            : "text-ink/55 hover:text-ink/70"
                        }`}
                      >
                        {n} of {state.wallet.policy.signers.length}
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}

            <p className="mt-2 flex items-start gap-2 text-[11px] leading-[1.55] text-ink/55">
              <KeyRound size={12} className="mt-0.5 shrink-0" />
              {state.wallet.policy.signers.length <= 1
                ? "One wallet signs and settles. No multisig to coordinate — add a second key any time."
                : `${state.wallet.policy.threshold} of ${state.wallet.policy.signers.length} keys must sign. Each signer uses their own wallet; Bonko stores the policy, never the keys.`}
            </p>
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHead
          title="Account"
          meta="Signed in on this browser"
          action={
            <Btn
              size="sm"
              variant="ghost"
              icon={<LogOut size={12} />}
              onClick={() => setConfirmOut(true)}
            >
              Sign out
            </Btn>
          }
        />
        <div className="flex items-center gap-3 p-4">
          <span className="flex size-9 items-center justify-center rounded-full bg-[#dce6dc] text-brand">
            <UserRound size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">
              {session?.name ?? "Signed in"}
            </p>
            <p className="truncate text-[11.5px] text-ink/55">{session?.email ?? "—"}</p>
          </div>
          <span className="rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-[10.5px] font-medium text-ink/50">
            Admin
          </span>
        </div>
      </Panel>

      <Panel>
        <PanelHead
          title="Sample workspace"
          meta="Replaces everything here with the Northwind demo"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="max-w-[520px] text-[11.5px] leading-[1.6] text-ink/58">
            Loading the sample <strong className="font-semibold text-ink/60">replaces</strong> this
            workspace&apos;s people, teams, runs, schedules and wallet with Northwind Studio&apos;s.
            Your account and workspace name stay. There is no undo.
          </p>
          <Btn
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={11} />}
            onClick={() => setConfirmReset(true)}
          >
            Load sample workspace
          </Btn>
        </div>
      </Panel>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Replace this workspace with the sample?"
        description="Your people, teams, runs, schedules and wallet activity are removed. This cannot be undone."
        footer={
          <>
            <Btn size="sm" onClick={() => setConfirmReset(false)}>
              Keep my data
            </Btn>
            <Btn
              size="sm"
              variant="danger"
              onClick={() => {
                reset();
                setConfirmReset(false);
                navigate("/app");
              }}
            >
              Replace with sample
            </Btn>
          </>
        }
      >
        <p className="text-[12.5px] leading-[1.6] text-ink/55">
          Runs, people, teams, schedules and wallet activity all go back to the sample. You stay
          signed in.
        </p>
      </Modal>

      <Modal
        open={confirmOut}
        onClose={() => setConfirmOut(false)}
        title="Sign out of Bonko?"
        description="Your workspace stays saved in this browser."
        footer={
          <>
            <Btn size="sm" onClick={() => setConfirmOut(false)}>
              Stay signed in
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                signOut();
                setConfirmOut(false);
                navigate("/login");
              }}
            >
              Sign out
            </Btn>
          </>
        }
      >
        <p className="text-[12.5px] leading-[1.6] text-ink/55">
          Sign back in with your email and any password — this preview has no password store.
        </p>
      </Modal>
    </div>
  );
}
