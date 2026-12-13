import type { ReactNode } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { Logo } from "../components/ui";

const proof = [
  "A whole batch settles on Cardano, split only when it has to be",
  "Approvals enforced before any money moves",
  "A receipt for every run, hash and all",
];

/**
 * Shared shell for sign-in and setup: a pine panel carrying the promise,
 * a quiet paper column for the single thing we need next.
 */
export function AuthFrame({
  children,
  footer,
}: {
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[1.02fr_1fr]">
      <aside
        className="relative hidden overflow-hidden bg-brand-deep px-12 py-11 text-paper lg:flex lg:flex-col lg:justify-between"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 4%, rgba(199,239,217,0.18), transparent 46%), radial-gradient(circle at 92% 92%, rgba(29,125,89,0.34), transparent 52%)",
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(247,247,243,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(247,247,243,0.5) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
            maskImage: "radial-gradient(circle at 30% 20%, black, transparent 72%)",
            WebkitMaskImage: "radial-gradient(circle at 30% 20%, black, transparent 72%)",
          }}
        />

        <a href="#/" className="relative inline-flex" aria-label="Bonko home">
          <Logo tone="light" size="md" />
        </a>

        <div className="relative max-w-[420px]">
          <p className="text-[11.5px] font-medium tracking-[0.02em] text-mint/70">
            Payment operations, settled simply
          </p>
          <h1 className="font-display mt-3 text-[44px] leading-[0.98] font-semibold tracking-[-0.035em] text-paper">
            Everyone paid.
            <br />
            <span className="italic">Nothing</span> to chase.
          </h1>
          <p className="mt-4 max-w-[350px] text-[13px] leading-[1.65] text-paper/55">
            Bonko replaces the spreadsheet, the wallet round-trip and the approval thread with one
            calm place to run Cardano payments.
          </p>

          <ul className="mt-8 space-y-2.5">
            {proof.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-[12.5px] text-paper/70">
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-mint/20 text-mint">
                  <Check size={9} strokeWidth={3.5} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center justify-between text-[11px] text-paper/40">
          <span>Preprod build · wallet-signed payments</span>
          <a
            href="#/"
            className="inline-flex items-center gap-1 transition-colors hover:text-paper/75"
          >
            Back to site <ArrowUpRight size={10} />
          </a>
        </div>
      </aside>

      <main className="flex min-h-dvh flex-col px-5 py-7 sm:px-10">
        <div className="flex items-center justify-between lg:hidden">
          <a href="#/" aria-label="Bonko home">
            <Logo size="sm" />
          </a>
          <a
            href="#/"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/58 hover:text-ink"
          >
            Back to site <ArrowUpRight size={10} />
          </a>
        </div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[392px]">{children}</div>
        </div>

        {footer && <div className="mx-auto w-full max-w-[392px]">{footer}</div>}
      </main>
    </div>
  );
}
