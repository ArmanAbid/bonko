import { Check, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import { Avatar } from "./ui";
import { useReducedMotion, useSectionProgress } from "./motion";
import { batch } from "../lib/data";

const steps = [
  {
    number: "01",
    title: "Prepare",
    line: "Everyone who gets paid, in one list.",
  },
  {
    number: "02",
    title: "Check",
    line: "Twenty-three checks pass. One needs you.",
  },
  {
    number: "03",
    title: "Authorize",
    line: "Two signatures. No shortcuts.",
  },
  {
    number: "04",
    title: "Reconcile",
    line: "One transaction. One receipt.",
  },
];

const people = batch.slice(0, 4);

function PreparePanel() {
  return (
    <div className="w-full">
      <div className="space-y-1.5">
        {people.map((p, i) => (
          <div
            key={p.name}
            className="flex items-center gap-3 rounded-xl border border-line/80 bg-[#fcfcfa] px-3 py-2.5"
            style={{ animation: `panel-in 520ms cubic-bezier(.16,1,.3,1) ${i * 70}ms both` }}
          >
            <Avatar initials={p.initials} tint={p.tint} size={30} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-ink">{p.name}</p>
              <p className="text-[10.5px] text-ink/55">{p.kind}</p>
            </div>
            <p className="font-mono text-[12.5px] font-medium text-ink tabular-nums">{p.amount}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between rounded-xl bg-brand px-4 py-3 text-white">
        <span className="text-[12px] text-white/60">Batch total</span>
        <span className="font-mono text-[15px] font-medium">148,200.00 ADA</span>
      </div>
    </div>
  );
}

function CheckPanel() {
  const checks = [
    { text: "Wallets valid", ok: true },
    { text: "Pay basis set", ok: true },
    { text: "Funds cover total", ok: true },
    { text: "Duplicate wallet", ok: false },
  ];
  return (
    <div className="w-full">
      <div className="flex items-end justify-between">
        <p className="font-serif text-[52px] leading-none tracking-[-0.02em] text-ink">
          23<span className="text-[22px] text-ink/30">/24</span>
        </p>
        <span className="mb-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-accent">
          <TriangleAlert size={12} /> 1 to review
        </span>
      </div>
      <div className="mt-5 space-y-2">
        {checks.map((c, i) => (
          <div
            key={c.text}
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
              c.ok ? "border-line/80 bg-[#fcfcfa]" : "border-accent/25 bg-accent/[0.06]"
            }`}
            style={{ animation: `panel-in 500ms cubic-bezier(.16,1,.3,1) ${i * 80}ms both` }}
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full ${
                c.ok ? "bg-brand text-white" : "bg-accent text-white"
              }`}
            >
              {c.ok ? <Check size={11} strokeWidth={3.5} /> : <TriangleAlert size={10} />}
            </span>
            <span className="text-[12.5px] font-medium text-ink/75">{c.text}</span>
            <span className="ml-auto text-[10.5px] text-ink/50">{c.ok ? "Pass" : "Review"}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11.5px] text-ink/55">Nothing moves until the flag is cleared.</p>
    </div>
  );
}

function AuthorizePanel() {
  const signers = [
    { name: "Lena Vogt", role: "Preparer", tint: "#dce6dc", signed: true, initials: "LV" },
    { name: "Tomas Okafor", role: "Approver", tint: "#dbe5ec", signed: true, initials: "TO" },
    { name: "Ana Rivera", role: "Approver", tint: "#d7e3cd", signed: false, initials: "AR" },
  ];
  return (
    <div className="w-full">
      <div className="flex items-center justify-between">
        <p className="font-serif text-[52px] leading-none tracking-[-0.02em] text-ink">
          2 <span className="text-[22px] text-ink/30">of 3</span>
        </p>
        <span className="mb-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-brand">
          <ShieldCheck size={12} /> Policy met
        </span>
      </div>
      <div className="mt-5 space-y-2">
        {signers.map((s, i) => (
          <div
            key={s.name}
            className="flex items-center gap-3 rounded-xl border border-line/80 bg-[#fcfcfa] px-3 py-2.5"
            style={{ animation: `panel-in 500ms cubic-bezier(.16,1,.3,1) ${i * 80}ms both` }}
          >
            <Avatar initials={s.initials} tint={s.tint} size={30} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-semibold text-ink">{s.name}</p>
              <p className="text-[10.5px] text-ink/55">{s.role}</p>
            </div>
            {s.signed ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand">
                <Check size={12} strokeWidth={3} /> Signed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 text-[11px] font-semibold text-white">
                <Wallet size={11} /> Sign
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11.5px] text-ink/55">Keys stay in the signer’s wallet.</p>
    </div>
  );
}

function ReconcilePanel() {
  return (
    <div className="w-full">
      <div className="relative overflow-hidden rounded-2xl bg-brand px-5 py-5 text-white">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-serif text-[40px] leading-none tracking-[-0.02em]">148,200.00</p>
            <p className="mt-2 text-[11px] text-white/50">ADA · 24 recipients</p>
          </div>
          <span className="flex size-10 items-center justify-center rounded-full bg-mint text-brand">
            <Check size={20} strokeWidth={3} />
          </span>
        </div>
        <div className="mt-6 space-y-2 border-t border-white/15 pt-3 text-[10.5px] text-white/50">
          <div className="flex justify-between">
            <span>Transaction</span>
            <span className="font-mono text-white/75">9f3c…e1a7</span>
          </div>
          <div className="flex justify-between">
            <span>Block</span>
            <span className="font-mono text-white/75">11,482,331</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const panels = [PreparePanel, CheckPanel, AuthorizePanel, ReconcilePanel];

function Stage({ step, index }: { step: (typeof steps)[number]; index: number }) {
  const Panel = panels[index];
  return (
    <div className="rounded-[22px] border border-line bg-white p-4 shadow-[0_1px_2px_rgba(15,26,21,0.03),0_50px_90px_-54px_rgba(13,59,44,0.5)] sm:p-6">
      <div key={step.title}>
        <Panel />
      </div>
    </div>
  );
}

/** Small screens, and anyone who asked for less motion: a plain, calm sequence. */
function Stacked({ staticLayout }: { staticLayout: boolean }) {
  return (
    <div className={`shell space-y-16 py-20 ${staticLayout ? "" : "lg:hidden"}`}>
      {steps.map((step, i) => (
        <div key={step.title}>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[11px] text-accent">{step.number}</span>
            <h3 className="font-serif text-[36px] leading-none tracking-[-0.02em] text-ink">
              {step.title}
            </h3>
          </div>
          <p className="mt-3 max-w-[320px] text-[14.5px] leading-[1.55] text-ink/55">{step.line}</p>
          <div className="mt-5">
            <Stage step={step} index={i} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RunStage() {
  const { ref, progress } = useSectionProgress<HTMLDivElement>();
  const reduced = useReducedMotion();
  const active = Math.min(steps.length - 1, Math.floor(progress * steps.length * 0.999));
  const step = steps[active];

  return (
    <div id="run" className="scroll-mt-16">
      <Stacked staticLayout={reduced} />
      <section
        ref={ref}
        className={`relative hidden h-[320vh] lg:block ${reduced ? "lg:hidden" : ""}`}
      >
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden bg-paper-deep/30">
        <div className="shell w-full">
          <div className="grid items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
            <div>
              <div className="hidden lg:block">
                {steps.map((s, i) => {
                  const isActive = i === active;
                  return (
                    <div
                      key={s.title}
                      className="flex items-baseline gap-4 overflow-hidden py-1 transition-all duration-500"
                      style={{ opacity: isActive ? 1 : 0.22 }}
                    >
                      <span
                        className="font-mono text-[11px] tabular-nums transition-colors duration-500"
                        style={{ color: isActive ? "#1d7d59" : "#0f1a15" }}
                      >
                        {s.number}
                      </span>
                      <span
                        className="font-serif tracking-[-0.02em] transition-all duration-500"
                        style={{
                          fontSize: isActive ? "clamp(2.4rem,3.8vw,3.6rem)" : "clamp(1.3rem,1.9vw,1.7rem)",
                          lineHeight: 1,
                        }}
                      >
                        {s.title}
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="mt-6 max-w-[330px] text-[15.5px] leading-[1.55] text-ink/55 lg:mt-7" key={step.title}>
                <span className="lg:hidden">
                  <span className="mr-2 font-mono text-[11px] text-accent">{step.number}</span>
                  <span className="font-serif text-[26px] tracking-[-0.02em] text-ink">
                    {step.title}
                  </span>
                  <br />
                </span>
                {step.line}
              </p>

              <div className="mt-8 hidden items-center gap-1.5 lg:flex" aria-hidden="true">
                {steps.map((s, i) => (
                  <span
                    key={s.number}
                    className="h-[3px] rounded-full transition-all duration-500"
                    style={{
                      width: i === active ? 34 : 14,
                      background: i <= active ? "#0d3b2c" : "#0f1a15",
                      opacity: i <= active ? 1 : 0.14,
                    }}
                  />
                ))}
              </div>
            </div>

            <Stage step={step} index={active} />
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-ink/5" aria-hidden="true">
          <div
            className="h-full bg-brand/70"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      </div>
      </section>
    </div>
  );
}
