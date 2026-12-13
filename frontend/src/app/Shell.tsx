import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  Check,
  Command,
  House,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  UsersRound,
  Boxes,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { Logo, cx } from "../components/ui";
import { appHref, parseAppRoute } from "./router";
import { useApp } from "./store";
import { useChain } from "./chain";
import { shortAddress } from "../lib/wallet";
import { notices } from "./analytics";
import { NewRunDialog } from "./NewRun";
import { Btn, LinkBtn } from "./kit";

const nav = [
  { section: "home", label: "Overview", icon: House, href: "/app" },
  { section: "runs", label: "Payment runs", icon: Send, href: "/app/runs" },
  { section: "schedules", label: "Schedules", icon: CalendarClock, href: "/app/schedules" },
  { section: "pay", label: "Quick pay", icon: Zap, href: "/app/pay" },
  { section: "people", label: "People", icon: UsersRound, href: "/app/people" },
  { section: "teams", label: "Teams", icon: Boxes, href: "/app/teams" },
  { section: "wallets", label: "Wallets", icon: Wallet, href: "/app/wallets" },
  { section: "settings", label: "Settings", icon: Settings2, href: "/app/settings" },
];

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { state, reset } = useApp();
  const { section } = parseAppRoute(window.location.hash.replace(/^#/, "") || "/app");
  const workspaceName = state.workspace?.name ?? "My workspace";
  const workspaceInitials = workspaceName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const accountName = state.session?.name ?? "Signed in";
  const accountInitials = accountName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-3">
        <a href="#/app" onClick={onNavigate} aria-label="Bonko workspace">
          <Logo size="sm" />
        </a>
      </div>

      <div className="px-3">
        <a
          href="#/app/settings"
          onClick={onNavigate}
          className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-white px-2.5 py-2 text-left transition-colors hover:border-ink/20"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-brand text-[10px] font-bold text-white">
            {workspaceInitials || "B"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold text-ink">
              {workspaceName}
            </span>
            <span className="block text-[11px] text-ink/55">Workspace settings</span>
          </span>
          <Settings2 size={13} className="shrink-0 text-ink/30" />
        </a>
      </div>

      <nav aria-label="Workspace" className="mt-5 flex-1 px-3">
        <ul className="space-y-0.5">
          {nav.map(({ section: key, label, icon: Icon, href }) => {
            const active = section === key;
            return (
              <li key={key}>
                <a
                  href={`#${href}`}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] transition-colors",
                    active
                      ? "bg-mint/55 font-semibold text-brand-deep"
                      : "font-medium text-ink/60 hover:bg-ink/[0.04] hover:text-ink",
                  )}
                >
                  <Icon size={15} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
                  {label}
                  {key === "runs" && (
                    <span className="ml-auto text-[11px] font-medium text-ink/50">
                      {state.runs.filter((r) => r.status !== "settled").length}
                    </span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="px-3 pb-3">
        <div className="rounded-lg border border-line bg-white p-2.5">
          <p className="text-[11.5px] font-medium text-ink/55">Preprod workspace</p>
          <p className="mt-1 text-[11px] leading-[1.45] text-ink/55">
            Saved to the Bonko backend. Payments are signed by your Cardano wallet.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand/80 transition-colors hover:text-brand"
          >
            <RotateCcw size={10} /> Clear this workspace
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2.5 border-t border-line px-4 py-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#dce6dc] text-[10px] font-semibold text-brand">
          {accountInitials || "B"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-semibold text-ink">{accountName}</span>
          <span className="block truncate text-[10.5px] text-ink/55">
            {state.session?.email ?? "Account"}
          </span>
        </span>
        <a
          href="#/app/settings"
          onClick={onNavigate}
          className="rounded-md p-1 text-ink/50 transition-colors hover:bg-ink/5 hover:text-ink"
          aria-label="Account settings"
        >
          <Settings2 size={13} />
        </a>
      </div>
    </div>
  );
}

function Palette({
  open,
  onClose,
  onNewRun,
}: {
  open: boolean;
  onClose: () => void;
  onNewRun: () => void;
}) {
  const { state } = useApp();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      const t = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  // Lock the page behind the overlay so the wheel doesn't scroll the workspace.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Escape closes from anywhere, not only while the input has focus.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const runs = state.runs
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .slice(0, 4)
      .map((r) => ({ id: r.id, label: r.name, meta: r.period, href: `/app/runs/${r.id}`, kind: "Run" }));
    const people = state.people
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q))
      .slice(0, 4)
      .map((p) => ({ id: p.id, label: p.name, meta: p.role, href: "/app/people", kind: "Person" }));
    const teams = state.teams
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .slice(0, 3)
      .map((t) => ({ id: t.id, label: t.name, meta: "Team", href: "/app/teams", kind: "Team" }));
    const actions = !q
      ? [
          { id: "pay", label: "Quick pay", meta: "One-off transfer", href: "/app/pay", kind: "Action" },
          {
            id: "new",
            label: "New payment run",
            meta: "Batch",
            href: "/app/runs",
            kind: "Action",
            action: "new-run" as const,
          },
          {
            id: "schedules",
            label: "Schedules",
            meta: "Recurring runs",
            href: "/app/schedules",
            kind: "Action",
          },
          {
            id: "settings",
            label: "Settings",
            meta: "Workspace & approvals",
            href: "/app/settings",
            kind: "Action",
          },
        ]
      : [];
    return [...actions, ...runs, ...people, ...teams];
  }, [query, state.runs, state.people, state.teams]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelectorAll<HTMLElement>("[data-palette-item]")[active];
    node?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search workspace"
        className="relative w-full max-w-[520px] overflow-hidden rounded-xl border border-line bg-white shadow-[0_40px_90px_-40px_rgba(15,26,21,0.5)]"
        style={{ animation: "panel-in 200ms cubic-bezier(.16,1,.3,1) both" }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5">
          <Search size={15} className="text-ink/50" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "Enter") {
                e.preventDefault();
                document
                  .querySelectorAll<HTMLAnchorElement>("[data-palette-item]")
                  [active]?.click();
                onClose();
              }
            }}
            placeholder="Search runs, people and teams"
            className="h-11 flex-1 bg-transparent text-[13.5px] text-ink placeholder:text-ink/50 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <span className="hidden items-center gap-0.5 text-[10px] text-ink/30 sm:inline-flex">
              <kbd className="rounded border border-line px-1 py-0.5">↑</kbd>
              <kbd className="rounded border border-line px-1 py-0.5">↓</kbd>
            </span>
            <kbd className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink/50">esc</kbd>
          </div>
        </div>
        <ul ref={listRef} className="max-h-[320px] overflow-y-auto py-1.5" role="listbox">
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-[12.5px] text-ink/55">Nothing found.</li>
          )}
          {results.map((r, i) => (
            <li key={`${r.kind}-${r.id}`}>
              <a
                data-palette-item
                href={`#${r.href}`}
                onClick={(e) => {
                  onClose();
                  if ("action" in r && r.action === "new-run") {
                    e.preventDefault();
                    onNewRun();
                  }
                }}
                onMouseEnter={() => setActive(i)}
                aria-selected={i === active}
                className={`flex items-center gap-2.5 px-3.5 py-2 transition-colors ${
                  i === active ? "bg-paper-deep/70" : "hover:bg-paper-deep/50"
                }`}
              >
                <span className="w-12 shrink-0 text-[10.5px] font-semibold tracking-wide text-ink/30 uppercase">
                  {r.kind}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                  {r.label}
                </span>
                <span className="shrink-0 text-[11.5px] text-ink/55">{r.meta}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const SEEN_KEY = "bonko.notices.seen";

function Notifications() {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const wrapRef = useRef<HTMLDivElement>(null);
  const items = notices(state);
  const unread = items.filter((n) => !seen.includes(n.id)).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markSeen = () => {
    const next = Array.from(new Set([...seen, ...items.map((n) => n.id)]));
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) markSeen();
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={unread ? `Notifications (${unread} new)` : "Notifications"}
        aria-expanded={open}
        onClick={toggle}
        className={`relative flex size-8 items-center justify-center rounded-lg border bg-white transition-colors ${
          open ? "border-ink/25 text-ink" : "border-line text-ink/50 hover:text-ink"
        }`}
      >
        <Bell size={14} />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent ring-2 ring-white" />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-[60px] z-[80] overflow-hidden rounded-xl border border-line bg-white shadow-[0_24px_60px_-24px_rgba(15,26,21,0.35)] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[330px]"
          style={{ animation: "panel-in 180ms cubic-bezier(.16,1,.3,1) both" }}
        >
          <div className="flex items-center justify-between border-b border-line/80 px-3.5 py-2.5">
            <p className="text-[12.5px] font-semibold text-ink">Notifications</p>
            <span className="text-[11px] text-ink/50">
              {items.length ? `${items.length} open` : "All clear"}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="px-4 py-7 text-center">
              <span className="mx-auto flex size-7 items-center justify-center rounded-full bg-mint/60 text-brand">
                <Check size={13} strokeWidth={3} />
              </span>
              <p className="mt-2 text-[12px] font-medium text-ink">Nothing needs you</p>
              <p className="mt-0.5 text-[11px] text-ink/55">Runs and approvals are all settled.</p>
            </div>
          ) : (
            <ul className="max-h-[320px] divide-y divide-line/60 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <a
                    href={`#${n.href}`}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-paper-deep/50"
                  >
                    <span
                      className={`mt-1 size-1.5 shrink-0 rounded-full ${
                        n.tone === "action" ? "bg-accent" : n.tone === "warn" ? "bg-[#b8862b]" : "bg-brand"
                      }`}
                    />
                    <span className="min-w-0">
                      <span className="block text-[12px] font-medium leading-snug text-ink">
                        {n.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink/58">{n.body}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between border-t border-line/80 px-3.5 py-2">
            <a
              href="#/app/runs"
              onClick={() => setOpen(false)}
              className="text-[11.5px] font-semibold text-brand hover:underline"
            >
              All runs
            </a>
            <span className="text-[10.5px] text-ink/30">Derived from your workspace</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [newRun, setNewRun] = useState(false);
  const { section } = parseAppRoute(window.location.hash.replace(/^#/, "") || "/app");

  const crumb = nav.find((n) => n.section === section)?.label ?? "Workspace";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((current) => !current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[236px] border-r border-line bg-[#fbfbf7] lg:block">
        <SidebarBody />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
          />
          <div className="relative h-full w-[270px] border-r border-line bg-[#fbfbf7]">
            <button
              type="button"
              onClick={() => setDrawer(false)}
              aria-label="Close menu"
              className="absolute top-4 right-3 z-10 flex size-7 items-center justify-center rounded-md text-ink/55 hover:bg-ink/5"
            >
              <X size={15} />
            </button>
            <SidebarBody onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-[236px]">
        <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 md:px-7">
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label="Open menu"
              className="flex size-8 items-center justify-center rounded-md border border-line bg-white text-ink/60 lg:hidden"
            >
              <Menu size={15} />
            </button>

            {/* On a phone the page heading carries the context, so the crumb
                steps aside instead of truncating to "Ove…". */}
            <div className="hidden min-w-0 items-center gap-1.5 text-[12px] sm:flex">
              <a
                href="#/"
                className="inline-flex items-center gap-1 text-ink/55 transition-colors hover:text-ink"
              >
                <ArrowLeft size={12} /> Site
              </a>
              <span className="text-ink/20" aria-hidden="true">
                /
              </span>
              <span className="truncate font-medium text-ink/70">{crumb}</span>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                aria-label="Search workspace"
                onClick={() => setPalette(true)}
                className="flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5 text-[12px] text-ink/55 transition-colors hover:border-ink/20 hover:text-ink/60"
              >
                <Search size={13} />
                <span className="hidden md:inline">Search</span>
                <span className="ml-2 hidden items-center gap-0.5 rounded border border-line px-1 py-0.5 text-[10px] md:inline-flex">
                  <Command size={9} />K
                </span>
              </button>
              {/* Wrapper, not a `hidden` class on the button: the button's own
                  `inline-flex` wins the display cascade on a phone. */}
              <span className="hidden sm:contents">
                <LinkBtn
                  href="#/app/pay"
                  size="sm"
                  variant="ghost"
                  icon={<Zap size={13} strokeWidth={2.2} />}
                >
                  Quick pay
                </LinkBtn>
              </span>
              <WalletChip />
              <Notifications />
              <Btn
                variant="primary"
                size="sm"
                icon={<Plus size={13} strokeWidth={2.4} />}
                onClick={() => setNewRun(true)}
              >
                New run
              </Btn>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1200px] px-4 pt-6 pb-20 md:px-7 md:pt-8">
          {children}
        </main>
      </div>

      <Palette
        open={palette}
        onClose={() => setPalette(false)}
        onNewRun={() => setNewRun(true)}
      />
      <NewRunDialog open={newRun} onClose={() => setNewRun(false)} />
    </div>
  );
}

export function AppLink({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <a href={appHref()} className={className}>
      {children}
    </a>
  );
}

/** The persistent "is a wallet connected?" affordance in the top bar. */
function WalletChip() {
  const { wallet, balanceAda, status } = useChain();
  return (
    <a
      href="#/app/wallets"
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2 text-[11.5px] font-medium text-ink/60 transition-colors hover:border-ink/20 hover:text-ink"
      title={wallet ? wallet.address : "Connect a CIP-30 wallet"}
    >
      <span
        className={`size-1.5 rounded-full ${
          wallet ? "bg-brand" : status === "connecting" ? "bg-[#c9a24a]" : "bg-ink/20"
        }`}
      />
      <Wallet size={12} />
      <span className="hidden sm:inline">
        {wallet
          ? balanceAda
            ? `${Number(balanceAda).toLocaleString("en-US", { maximumFractionDigits: 2 })} ADA`
            : shortAddress(wallet.address)
          : "Connect wallet"}
      </span>
    </a>
  );
}
