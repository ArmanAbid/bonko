import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Database, Plus, Trash2, UsersRound } from "lucide-react";
import { AuthFrame } from "./AuthFrame";
import { navigate } from "./router";
import { money, useApp } from "./store";

type MemberDraft = { name: string; role: string; amount: string };

const emptyMember = (): MemberDraft => ({ name: "", role: "", amount: "" });

const steps = ["Workspace", "Team", "Funding"];

export function Setup() {
  const { state, startWorkspace, completeSetup } = useApp();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"sample" | "fresh">("fresh");
  const [workspaceName, setWorkspaceName] = useState("");
  const [teamName, setTeamName] = useState("Core team");
  const [members, setMembers] = useState<MemberDraft[]>([emptyMember(), emptyMember()]);
  const [address, setAddress] = useState("addr1qx2kd9m4f7p0svy8n3c6hzt5e2rqw7lkj4u");
  const [balance, setBalance] = useState("50000");
  const [signerMode, setSignerMode] = useState<"single" | "multi">("single");
  const [threshold, setThreshold] = useState(2);

  useEffect(() => {
    if (state.workspace?.setupComplete) navigate("/app");
  }, [state.workspace?.setupComplete]);

  const named = workspaceName.trim().length > 1;
  const kept = members.filter((m) => m.name.trim().length > 1);
  const projected = kept.reduce((s, m) => s + (Number(m.amount) || 0), 0);

  const updateMember = (index: number, patch: Partial<MemberDraft>) =>
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));

  const continueFromName = () => {
    if (!named) return;
    if (mode === "sample") {
      startWorkspace({ name: workspaceName, mode: "sample" });
      navigate("/app");
      return;
    }
    setStep(1);
  };

  const finish = () => {
    completeSetup({
      name: workspaceName,
      teamName,
      people: kept.map((m) => ({
        name: m.name,
        role: m.role,
        amount: Number(m.amount) || 0,
      })),
      wallet: {
        address,
        balance: Number(balance) || 0,
        threshold,
        signerMode,
      },
    });
    navigate("/app");
  };

  return (
    <AuthFrame
      footer={
        <p className="text-center text-[11px] leading-[1.6] text-ink/50">
          You can rename the workspace, edit policy or add people later in Settings.
        </p>
      }
    >
      <div>
        <ol className="flex items-center gap-1.5" aria-label="Setup progress">
          {steps.map((label, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5">
                <span
                  className={`flex size-4.5 shrink-0 items-center justify-center rounded-full text-[9.5px] font-bold ${
                    done
                      ? "bg-brand text-white"
                      : active
                        ? "bg-mint text-brand ring-1 ring-brand/25"
                        : "bg-ink/[0.06] text-ink/50"
                  }`}
                >
                  {done ? <Check size={9} strokeWidth={3.5} /> : i + 1}
                </span>
                <span
                  className={`truncate text-[11px] ${
                    active ? "font-semibold text-ink" : "text-ink/50"
                  }`}
                >
                  {label}
                </span>
                {i < steps.length - 1 && (
                  <span className={`h-px flex-1 ${done ? "bg-brand/25" : "bg-line"}`} />
                )}
              </li>
            );
          })}
        </ol>

        <div className="mt-5">
          {step === 0 && (
            <>
              <h2 className="font-display text-[28px] leading-[1.06] font-semibold tracking-[-0.035em] text-ink">
                Name your workspace.
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-[1.6] text-ink/58">
                This is what your team sees. You can change it later.
              </p>

              <label className="mt-5 block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink/60">
                  Workspace name
                </span>
                <input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Northwind Studio"
                  autoFocus
                  className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                />
              </label>

              <div className="mt-5 space-y-2">
                <p className="text-[12px] font-medium text-ink/60">How should it start?</p>
                {[
                  {
                    key: "fresh" as const,
                    title: "Set up my team",
                    body: "Start empty and add your first people and funding.",
                    icon: <UsersRound size={14} />,
                  },
                  {
                    key: "sample" as const,
                    title: "Use sample workspace",
                    body: "Northwind Studio with people, runs and history to explore.",
                    icon: <Database size={14} />,
                  },
                ].map((option) => {
                  const active = mode === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setMode(option.key)}
                      aria-pressed={active}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                        active
                          ? "border-brand/35 bg-mint/25"
                          : "border-line bg-white hover:border-ink/20 hover:bg-paper-soft"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${
                          active ? "bg-brand text-white" : "bg-paper-deep/70 text-ink/58"
                        }`}
                      >
                        {option.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold text-ink">
                          {option.title}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-[1.5] text-ink/58">
                          {option.body}
                        </span>
                      </span>
                      <span
                        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                          active ? "border-brand bg-brand text-white" : "border-ink/20"
                        }`}
                      >
                        {active && <Check size={9} strokeWidth={3.5} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={continueFromName}
                disabled={!named}
                className="mt-5 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-brand bg-brand text-[13px] font-semibold text-white transition-colors hover:border-brand-deep hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-45"
              >
                {mode === "sample" ? "Open sample workspace" : "Continue"}
                <ArrowRight size={14} />
              </button>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="font-display text-[28px] leading-[1.06] font-semibold tracking-[-0.035em] text-ink">
                Who gets paid?
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-[1.6] text-ink/58">
                One team and a few people is enough. Wallets and bonuses come later.
              </p>

              <label className="mt-5 block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink/60">
                  First team
                </span>
                <input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Core team"
                  className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                />
              </label>

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-ink/60">People</span>
                  <span className="text-[11px] text-ink/50">
                    {kept.length} added · {money(projected)} ADA per run
                  </span>
                </div>

                {members.map((member, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-line bg-white p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={member.name}
                        onChange={(e) => updateMember(i, { name: e.target.value })}
                        placeholder="Full name"
                        aria-label={`Person ${i + 1} name`}
                        className="h-8 min-w-0 flex-1 rounded-md border border-line bg-paper-soft px-2 text-[12.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setMembers((prev) => prev.filter((_, index) => index !== i))}
                        aria-label={`Remove person ${i + 1}`}
                        disabled={members.length === 1}
                        className="rounded-md p-1.5 text-ink/25 transition-colors hover:bg-ink/5 hover:text-ink/60 disabled:opacity-30"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-[1fr_96px] gap-1.5">
                      <input
                        value={member.role}
                        onChange={(e) => updateMember(i, { role: e.target.value })}
                        placeholder="Role (optional)"
                        aria-label={`Person ${i + 1} role`}
                        className="h-8 min-w-0 rounded-md border border-line bg-paper-soft px-2 text-[12px] text-ink placeholder:text-ink/30 focus:border-accent focus:bg-white focus:outline-none"
                      />
                      <input
                        value={member.amount}
                        onChange={(e) =>
                          updateMember(i, { amount: e.target.value.replace(/[^0-9.]/g, "") })
                        }
                        inputMode="decimal"
                        placeholder="ADA"
                        aria-label={`Person ${i + 1} default pay in ADA`}
                        className="h-8 rounded-md border border-line bg-paper-soft px-2 text-right text-[12px] tabular-nums text-ink placeholder:text-ink/30 focus:border-accent focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                ))}

                {members.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setMembers((prev) => [...prev, emptyMember()])}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-brand hover:underline"
                  >
                    <Plus size={11} /> Add another person
                  </button>
                )}
              </div>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-[12.5px] font-semibold text-ink/60 transition-colors hover:border-ink/20 hover:text-ink"
                >
                  <ArrowLeft size={13} /> Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand bg-brand text-[13px] font-semibold text-white transition-colors hover:border-brand-deep hover:bg-brand-deep"
                >
                  Continue <ArrowRight size={14} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="mt-2 w-full text-center text-[11px] text-ink/50 hover:text-ink/60"
              >
                I&apos;ll add people later
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="font-display text-[28px] leading-[1.06] font-semibold tracking-[-0.035em] text-ink">
                Connect funding.
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-[1.6] text-ink/58">
                Bonko never holds keys — it watches the balance and enforces the approval rule.
              </p>

              <label className="mt-5 block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink/60">
                  Funding wallet
                </span>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  spellCheck={false}
                  className="h-10 w-full rounded-lg border border-line bg-white px-3 font-mono text-[11.5px] text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                />
                <span className="mt-1 block text-[10.5px] text-ink/50">
                  A demo address, pre-filled so you can look around.
                </span>
              </label>

              <label className="mt-3 block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink/60">
                  Opening balance (ADA)
                </span>
                <input
                  value={balance}
                  onChange={(e) => setBalance(e.target.value.replace(/[^0-9.]/g, ""))}
                  inputMode="decimal"
                  className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] tabular-nums text-ink placeholder:text-ink/30 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                />
              </label>

              <div className="mt-4">
                <span className="mb-1.5 block text-[12px] font-medium text-ink/60">
                  Who signs a run?
                </span>
                <div className="space-y-1.5">
                  {[
                    {
                      key: "single" as const,
                      title: "Just my key",
                      body: "One wallet signs and settles. No multisig to coordinate.",
                    },
                    {
                      key: "multi" as const,
                      title: "Me and teammates",
                      body: "Two or three keys, with a signing threshold you pick.",
                    },
                  ].map((option) => {
                    const active = signerMode === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => {
                          setSignerMode(option.key);
                          if (option.key === "multi") setThreshold(Math.min(2, kept.length + 1));
                        }}
                        aria-pressed={active}
                        className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? "border-brand/35 bg-mint/25"
                            : "border-line bg-white hover:border-ink/20"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                            active ? "border-brand bg-brand text-white" : "border-ink/20"
                          }`}
                        >
                          {active && <Check size={9} strokeWidth={3.5} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[12px] font-semibold text-ink">
                            {option.title}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] leading-[1.5] text-ink/58">
                            {option.body}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {signerMode === "multi" && (
                  <div className="mt-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      {[2, 3].filter((n) => n <= Math.min(3, kept.length + 1)).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setThreshold(n)}
                          aria-pressed={threshold === n}
                          className={`h-9 rounded-lg border text-[12px] font-semibold transition-colors ${
                            threshold === n
                              ? "border-brand bg-mint/40 text-brand-deep"
                              : "border-line bg-white text-ink/50 hover:border-ink/20"
                          }`}
                        >
                          {n} of {Math.min(3, kept.length + 1)}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-[1.5] text-ink/50">
                      You plus {Math.min(2, kept.length)} teammate
                      {Math.min(2, kept.length) === 1 ? "" : "s"} hold keys.{" "}
                      {threshold === 1
                        ? "One signature settles."
                        : `${threshold} signatures settle a run.`}
                    </p>
                  </div>
                )}

                {signerMode === "single" && (
                  <p className="mt-1.5 text-[10.5px] leading-[1.5] text-ink/50">
                    One signature settles a run. You can add approvers later in Settings.
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-[12.5px] font-semibold text-ink/60 transition-colors hover:border-ink/20 hover:text-ink"
                >
                  <ArrowLeft size={13} /> Back
                </button>
                <button
                  type="button"
                  onClick={finish}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand bg-brand text-[13px] font-semibold text-white transition-colors hover:border-brand-deep hover:bg-brand-deep"
                >
                  Finish setup <Check size={14} strokeWidth={2.6} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </AuthFrame>
  );
}
