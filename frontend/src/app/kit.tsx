import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { useEffect } from "react";
import { Check, X } from "lucide-react";
import { cx } from "../components/ui";
import type { RunStatus } from "./store";

/* ---------------------------------------------------------------- surfaces */

export function Panel({
  children,
  className = "",
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "aside";
}) {
  // Never emit both bg-white and a caller's bg-*: Tailwind resolves by CSS order,
  // so a dark panel can silently render white with invisible white text.
  const ownsBackground = /(^|\s)bg-/.test(className);
  const ownsBorder = /(^|\s)border-(brand|mint|ink|line|accent|white)/.test(className);
  return (
    <Tag
      className={cx(
        "rounded-xl border",
        ownsBackground ? "" : "bg-white",
        ownsBorder ? "" : "border-line",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function PanelHead({
  title,
  meta,
  action,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/80 px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {meta && <p className="mt-0.5 text-[11.5px] text-ink/58">{meta}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------------------------------------- buttons */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "quiet" | "danger";
  size?: "sm" | "md";
  icon?: ReactNode;
};

export function Btn({
  variant = "ghost",
  size = "md",
  icon,
  className,
  children,
  ...rest
}: BtnProps) {
  const styles: Record<string, string> = {
    primary:
      "bg-brand text-white border-brand hover:bg-brand-deep hover:border-brand-deep shadow-[0_8px_18px_-12px_rgba(13,59,44,0.7)]",
    ghost: "bg-white text-ink border-line hover:bg-paper-soft hover:border-ink/20",
    quiet: "bg-transparent text-ink/60 border-transparent hover:bg-ink/[0.04] hover:text-ink",
    danger: "bg-transparent text-[#9a3b2f] border-transparent hover:bg-[#9a3b2f]/[0.07]",
  };
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]",
        styles[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function LinkBtn({
  href,
  children,
  variant = "ghost",
  size = "md",
  icon,
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost" | "quiet";
  size?: "sm" | "md";
  icon?: ReactNode;
  className?: string;
}) {
  const styles: Record<string, string> = {
    primary:
      "bg-brand text-white border-brand hover:bg-brand-deep hover:border-brand-deep shadow-[0_8px_18px_-12px_rgba(13,59,44,0.7)]",
    ghost: "bg-white text-ink border-line hover:bg-paper-soft hover:border-ink/20",
    quiet: "bg-transparent text-ink/60 border-transparent hover:bg-ink/[0.04] hover:text-ink",
  };
  return (
    <a
      href={href}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border font-semibold transition-colors",
        size === "sm" ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]",
        styles[variant],
        className,
      )}
    >
      {icon}
      {children}
    </a>
  );
}

/* ------------------------------------------------------------------ status */

const statusMap: Record<RunStatus, { label: string; dot: string; chip: string }> = {
  draft: { label: "Draft", dot: "bg-ink/35", chip: "bg-ink/[0.05] text-ink/60" },
  review: { label: "In review", dot: "bg-[#b8862b]", chip: "bg-[#b8862b]/[0.1] text-[#8a6420]" },
  approved: { label: "Approved", dot: "bg-accent", chip: "bg-mint/60 text-brand" },
  settled: { label: "Settled", dot: "bg-brand", chip: "bg-brand/[0.07] text-brand" },
};

export function Status({ status }: { status: RunStatus }) {
  const s = statusMap[status];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-semibold",
        s.chip,
      )}
    >
      <span className={cx("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

/* -------------------------------------------------------------------- money */

export function Money({
  value,
  asset = "ADA",
  className,
}: {
  value: number;
  asset?: string;
  className?: string;
}) {
  return (
    <span className={cx("tabular-nums", className)}>
      {value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      <span className="ml-1 text-[max(10px,0.62em)] font-medium text-current opacity-45">{asset}</span>
    </span>
  );
}

/* -------------------------------------------------------------------- forms */

export function Field({
  label,
  hint,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = rest.id ?? `f-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <label htmlFor={id} className={cx("block", className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-ink/60">{label}</span>
      <input
        id={id}
        className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink placeholder:text-ink/30 focus:border-accent focus:outline-none"
        {...rest}
      />
      {hint && <span className="mt-1 block text-[11px] text-ink/55">{hint}</span>}
    </label>
  );
}

export function Select({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const id = `s-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <label htmlFor={id} className={cx("block", className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-ink/60">{label}</span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full appearance-none rounded-lg border border-line bg-white px-3 text-[13px] text-ink focus:border-accent focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/* -------------------------------------------------------------------- modal */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** 460px fits a form; 720px fits a preview table. */
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto p-0 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative max-h-[92dvh] w-full ${wide ? "max-w-[720px]" : "max-w-[460px]"} overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-white p-5 shadow-[0_30px_80px_-30px_rgba(15,26,21,0.4)] sm:max-h-[88dvh] sm:rounded-2xl`}
        style={{ animation: "panel-in 240ms cubic-bezier(.16,1,.3,1) both" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[17px] leading-tight font-semibold tracking-[-0.02em] text-ink">
              {title}
            </h2>
            {description && <p className="mt-1 text-[12.5px] text-ink/50">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-7 items-center justify-center rounded-md text-ink/55 transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>
        <div className="mt-4">{children}</div>
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ helpers */

export function CheckLine({
  ok,
  label,
  detail,
  pending,
}: {
  ok: boolean;
  label: string;
  detail: string;
  pending?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5 py-2">
      <span
        className={cx(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full",
          pending
            ? "border border-ink/20 bg-white"
            : ok
              ? "bg-brand text-white"
              : "bg-[#b8862b] text-white",
        )}
      >
        {!pending && <Check size={9} strokeWidth={3.5} />}
      </span>
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-[11.5px] leading-[1.45] text-ink/58">{detail}</p>
      </div>
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <p className="text-[13.5px] font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-[320px] text-[12.5px] leading-[1.5] text-ink/58">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
