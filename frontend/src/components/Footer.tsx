import { ArrowUpRight } from "lucide-react";
import { Cta } from "./ui";
import { Mask, Parallax, useReducedMotion } from "./motion";

const links = [
  { label: "Open the app", href: "#/app" },
  { label: "The run", href: "#run" },
  { label: "Who you pay", href: "#people" },
  { label: "Cardano", href: "#cardano" },
  { label: "Email us", href: "mailto:hello@bonko.xyz" },
];

export function Footer() {
  const reduced = useReducedMotion();

  return (
    <footer className="relative overflow-hidden border-t border-line bg-paper">
      {/* soft light behind the headline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
        style={{
          background:
            "radial-gradient(60% 100% at 50% 0%, rgba(255,255,255,0.85) 0%, rgba(241,238,227,0) 72%)",
        }}
      />

      <div className="shell relative flex flex-col items-center pt-20 pb-12 text-center md:pt-28 md:pb-14">
        <h2 className="display-1 max-w-[900px] text-ink">
          <Mask delay={40}>Nothing left to chase.</Mask>
        </h2>

        <p className="mt-6 max-w-[430px] text-[15.5px] leading-[1.65] text-ink/55">
          One run from list to receipt, with the proof attached.
        </p>

        <div className="mt-8 flex flex-col items-center gap-3">
          <Cta
            href="mailto:hello@bonko.xyz?subject=Private%20run"
            className="h-[52px] px-7 text-[15px] shadow-[0_18px_30px_-18px_rgba(13,59,44,0.55)]"
          >
            Request a private run
          </Cta>
          <a
            href="#cardano"
            className="link-underline text-[12.5px] font-medium text-ink/58 transition-colors hover:text-ink"
          >
            See how settlement works
          </a>
        </div>

        <nav aria-label="Footer" className="mt-14 w-full border-t border-line pt-6 md:mt-16">
          <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-14">
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="text-[13.5px] font-medium text-ink/70 underline decoration-ink/25 decoration-1 underline-offset-[5px] transition-colors hover:text-ink hover:decoration-ink/60"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <p className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] text-ink/50">
          <span>© 2026 Bonko Labs</span>
          <span className="text-ink/20" aria-hidden="true">/</span>
          <span>Preprod build · payments signed in your wallet</span>
          <span className="text-ink/20" aria-hidden="true">/</span>
          <span className="inline-flex items-center gap-1 text-brand/60">
            <ArrowUpRight size={10} aria-hidden="true" /> Built on Cardano
          </span>
        </p>
      </div>

      {/* Oversized ghost wordmark, cropped by the page edge */}
      <div className="relative h-[clamp(120px,26vw,340px)] select-none overflow-hidden" aria-hidden="true">
        <Parallax distance={reduced ? 0 : 16} className="absolute inset-x-0 bottom-0">
          <p
            className="w-full translate-y-[18%] text-center font-display leading-[0.78] font-bold tracking-[-0.05em] whitespace-nowrap text-brand/[0.13]"
            style={{ fontSize: "clamp(9rem, 40vw, 30rem)" }}
          >
            bonko
            <span className="text-brand/[0.2]">.</span>
          </p>
        </Parallax>
      </div>
    </footer>
  );
}
