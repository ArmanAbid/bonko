import { ArrowRight } from "lucide-react";
import { Avatar } from "./ui";
import { useReducedMotion, useSectionProgress } from "./motion";

const kinds = [
  {
    label: "Employee",
    initials: "AR",
    tint: "#d7e3cd",
    name: "Ana Rivera",
    role: "Product designer",
    amount: "4,200.00",
    asset: "ADA",
    basis: "Fixed monthly",
    note: "Same record, every cycle.",
  },
  {
    label: "Contractor",
    initials: "MC",
    tint: "#dce7df",
    name: "Milo Chen",
    role: "Brand studio",
    amount: "1,850.00",
    asset: "ADA",
    basis: "Milestone 2",
    note: "Invoice attached, context kept.",
  },
  {
    label: "Contributor",
    initials: "PN",
    tint: "#d9e0ec",
    name: "Priya Nair",
    role: "Docs contributor",
    amount: "620.00",
    asset: "USDC",
    basis: "Per contribution",
    note: "No employment record needed.",
  },
];

function Card({ person }: { person: (typeof kinds)[number] }) {
  return (
    <div className="relative rounded-[22px] border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,26,21,0.03),0_50px_90px_-54px_rgba(13,59,44,0.45)]">
      <div key={person.label} style={{ animation: "panel-in 620ms cubic-bezier(.16,1,.3,1) both" }}>
        <div className="flex items-start gap-3">
          <Avatar initials={person.initials} tint={person.tint} size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] leading-tight font-semibold text-ink">{person.name}</p>
            <p className="mt-0.5 text-[12px] text-ink/58">{person.role}</p>
          </div>
          <span className="mt-1 text-[12px] font-medium text-brand/70">{person.label}</span>
        </div>

        <p className="mt-6 font-mono text-[34px] leading-none font-medium tracking-[-0.03em] text-ink">
          {person.amount}
          <span className="ml-2 font-sans text-[12px] font-semibold tracking-normal text-ink/55">
            {person.asset}
          </span>
        </p>

        <dl className="mt-6 space-y-2.5 border-t border-line pt-4">
          {[
            ["Pay basis", person.basis],
            ["Asset", person.asset],
            ["Schedule", person.label === "Employee" ? "Last Friday" : "On approval"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="text-[11.5px] text-ink/50">{k}</dt>
              <dd className="text-[12.5px] font-medium text-ink/75">{v}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-5 flex items-center gap-1.5 text-[11.5px] text-brand/70">
          <ArrowRight size={12} /> {person.note}
        </p>
      </div>
    </div>
  );
}

function Heading() {
  return (
    <>
      <h2 className="display-2 max-w-[520px] text-ink">
        One record.
        <br />
        <span className="text-brand">Any relationship.</span>
      </h2>
      <p className="mt-6 max-w-[380px] text-[15px] leading-[1.6] text-ink/55">
        Salary, invoices, one-offs. Bonko pays people — it doesn’t classify them.
      </p>
    </>
  );
}

export function Identity() {
  const { ref, progress } = useSectionProgress<HTMLDivElement>();
  const reduced = useReducedMotion();
  const active = Math.min(kinds.length - 1, Math.floor(progress * kinds.length * 0.999));
  const person = kinds[active];

  return (
    <div id="people" className="scroll-mt-16">
      <div className={`shell py-20 ${reduced ? "" : "lg:hidden"}`}>
        <Heading />
        <div className="mt-10 space-y-4">
          {kinds.map((k) => (
            <Card key={k.label} person={k} />
          ))}
        </div>
      </div>

    <section ref={ref} className={`relative hidden h-[230vh] lg:block ${reduced ? "lg:hidden" : ""}`}>
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden">
        <div className="shell w-full">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_0.85fr] lg:gap-20">
            <div>
              <Heading />

            </div>

            <Card person={person} />
          </div>
        </div>
      </div>
    </section>
    </div>
  );
}
