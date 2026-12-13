import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function delay(ms: number, kind: "rise" | "reveal" = "rise"): CSSProperties {
  return { [kind === "rise" ? "--rise-delay" : "--reveal-delay"]: `${ms}ms` } as CSSProperties;
}

/**
 * Bonko mark: a bold, monoline "b" — one continuous stroke weight, round
 * terminals, and a mint counter that reads as a coin resting in the bowl.
 * No ornament, no mask tricks: it holds at 16px and scales to the footer.
 */
export function LogoMark({
  size = 28,
  tone = "dark",
  className,
}: {
  size?: number;
  tone?: "dark" | "light";
  className?: string;
}) {
  const glyph = tone === "dark" ? "#0d3b2c" : "#f7f7f3";
  const counter = tone === "dark" ? "#c7efd9" : "#0d3b2c";

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      className={cx("shrink-0", className)}
    >
      <g fill="none" stroke={glyph} strokeWidth="5.6" strokeLinecap="round">
        <path d="M9.9 6.2V23.4" />
        <circle cx="18.2" cy="19.2" r="7" />
      </g>
      <circle cx="18.2" cy="19.2" r="2.7" fill={counter} />
    </svg>
  );
}

export function Logo({
  tone = "dark",
  size = "md",
  compact = false,
}: {
  tone?: "dark" | "light";
  size?: "sm" | "md" | "lg";
  compact?: boolean;
}) {
  const mark = size === "sm" ? 19 : size === "lg" ? 32 : 26;
  const word = size === "sm" ? "text-[18px]" : size === "lg" ? "text-[27px]" : "text-[22px]";
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={mark} tone={tone} />
      {!compact && (
        <span
          className={cx(
            "font-display leading-none font-bold tracking-[-0.045em]",
            word,
            tone === "dark" ? "text-ink" : "text-paper",
          )}
        >
          bonko
          <span className={tone === "dark" ? "text-accent" : "text-mint"}>.</span>
        </span>
      )}
    </span>
  );
}

export function Avatar({
  initials,
  tint = "#d7e3cd",
  size = 30,
}: {
  initials: string;
  tint?: string;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-ink/10 font-mono font-medium text-brand"
      style={{
        width: size,
        height: size,
        background: tint,
        fontSize: Math.max(9, Math.round(size * 0.33)),
        letterSpacing: "0.02em",
      }}
    >
      {initials}
    </span>
  );
}

export function Cta({
  href,
  children,
  variant = "primary",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost" | "light";
  className?: string;
}) {
  return (
    <a href={href} className={cx("btn", `btn-${variant}`, className)}>
      {children}
      <ArrowRight size={16} strokeWidth={2.2} className="btn-arrow" aria-hidden="true" />
    </a>
  );
}

export function TextLink({
  href,
  children,
  tone = "ink",
}: {
  href: string;
  children: ReactNode;
  tone?: "ink" | "paper";
}) {
  return (
    <a
      href={href}
      className={cx(
        "link-underline inline-flex items-center gap-1.5 text-[14px] font-semibold",
        tone === "ink" ? "text-brand" : "text-paper",
      )}
    >
      {children}
      <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
    </a>
  );
}

export function LiveDot({ tone = "accent" }: { tone?: "accent" | "mint" }) {
  return (
    <span className="relative inline-flex size-2">
      <span
        className={cx("absolute inline-flex size-full rounded-full opacity-60", tone === "accent" ? "bg-accent" : "bg-mint")}
        style={{ animation: "pulse-ring 2.8s cubic-bezier(.2,.6,.3,1) infinite" }}
      />
      <span className={cx("relative inline-flex size-2 rounded-full", tone === "accent" ? "bg-accent" : "bg-mint")} />
    </span>
  );
}
