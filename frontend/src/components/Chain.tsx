import { Check } from "lucide-react";
import { useInView, Mask } from "./motion";

export function Chain() {
  const card = useInView<HTMLDivElement>(0.3);

  return (
    <section id="cardano" className="relative scroll-mt-0 overflow-hidden bg-brand text-paper">
      <div className="shell py-24 md:py-32">
        <div className="mx-auto max-w-[760px] text-center">
          <h2 className="display-2 text-paper">
            <Mask>Settled once.</Mask>
            <br />
            <Mask delay={90}>
              <span className="text-mint">Provable forever.</span>
            </Mask>
          </h2>
          <p className="mx-auto mt-6 max-w-[400px] text-[15px] leading-[1.6] text-paper/55">
            Every payment lands on Cardano in one settlement, with a receipt you can hand to anyone.
          </p>
        </div>

        <div
          ref={card.ref}
          className={`mx-auto mt-14 max-w-[560px] transition-all duration-[900ms] ease-[cubic-bezier(.16,1,.3,1)] ${
            card.inView ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
          }`}
        >
          <div className="rounded-[20px] border border-paper/12 bg-brand-deep/50 p-6 backdrop-blur-sm sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-serif text-[46px] leading-none tracking-[-0.02em] sm:text-[54px]">
                  148,200<span className="text-[20px] text-paper/40">.00</span>
                </p>
                <p className="mt-2 text-[11.5px] text-paper/45">ADA · 24 recipients</p>
              </div>
              <span className="flex size-11 items-center justify-center rounded-full bg-mint text-brand">
                <Check size={22} strokeWidth={3} />
              </span>
            </div>

            <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-paper/12 pt-5">
              {[
                ["Transaction", "9f3c…e1a7"],
                ["Block", "11,482,331"],
                ["Network fee", "0.17 ADA"],
                ["Signatures", "3 of 3"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[10.5px] text-paper/35">{k}</dt>
                  <dd className="mt-1 font-mono text-[12.5px] text-paper/80">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

        </div>
      </div>
    </section>
  );
}
