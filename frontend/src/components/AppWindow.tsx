import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  LayoutGrid,
  Search,
  Send,
  Settings2,
  Users,
  Wallet,
} from "lucide-react";
import { batch } from "../lib/data";
import { Avatar, Logo, cx } from "./ui";

const nav = [
  { icon: LayoutGrid, label: "Overview" },
  { icon: Send, label: "Payment runs", active: true },
  { icon: Users, label: "Recipients" },
  { icon: Wallet, label: "Wallets" },
];

const signers = [
  { name: "Lena Vogt", role: "Preparer", initials: "LV", tint: "#dce6dc", done: true },
  { name: "Tomas Okafor", role: "Approver", initials: "TO", tint: "#dbe5ec", done: true },
  { name: "Ana Rivera", role: "Approver", initials: "AR", tint: "#d7e3cd", done: false },
];

export function AppWindow() {
  return (
    <div className="relative overflow-hidden rounded-[16px] border border-line/90 bg-white shadow-[0_2px_4px_rgba(15,26,21,0.04),0_60px_110px_-50px_rgba(13,59,44,0.45)] sm:rounded-[20px]">
      <div className="flex">
        {/* sidebar */}
        <aside className="hidden w-[188px] shrink-0 flex-col justify-between border-r border-line/80 bg-[#fbfbf7] px-3 py-5 md:flex">
          <div>
            <div className="flex items-center justify-between px-1">
              <Logo tone="dark" size="sm" />
              <ChevronDown size={13} className="text-ink/30" aria-hidden="true" />
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-line/80 bg-white px-2.5 py-2">
              <span className="flex size-6 items-center justify-center rounded-md bg-brand text-[9px] font-bold text-white">
                NS
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-ink">Northwind Studio</p>
                <p className="text-[9px] text-ink/50">Operations</p>
              </div>
            </div>

            <nav aria-label="Preview navigation" className="mt-4 space-y-0.5">
              {nav.map(({ icon: Icon, label, active }) => (
                <div
                  key={label}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[11px]",
                    active ? "bg-mint/60 font-semibold text-brand-deep" : "text-ink/50",
                  )}
                >
                  <Icon size={13} strokeWidth={1.9} aria-hidden="true" />
                  {label}
                </div>
              ))}
            </nav>
          </div>

          <div className="space-y-3">
            <div className="rounded-lg border border-line/80 bg-white p-2.5">
              <p className="text-[9px] text-ink/50">Next payday</p>
              <p className="mt-1 text-[11px] font-semibold text-ink">Fri, 30 Oct</p>
              <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-ink/[0.07]">
                <div className="h-full w-[72%] rounded-full bg-brand" />
              </div>
            </div>
            <div className="flex items-center gap-2 px-1 text-ink/55">
              <Settings2 size={12} aria-hidden="true" />
              <span className="text-[10px]">Settings</span>
              <Avatar initials="LV" tint="#dce6dc" size={20} />
            </div>
          </div>
        </aside>

        {/* main */}
        <div className="min-w-0 flex-1">
          <div className="flex h-12 items-center justify-between gap-3 border-b border-line/70 px-4">
            <p className="font-mono text-[9px] text-ink/50">
              Payment runs <span className="mx-1.5 text-ink/20">/</span>
              <span className="text-ink/60">October run</span>
            </p>
            <div className="flex items-center gap-3 text-ink/30">
              <Search size={13} aria-hidden="true" />
              <Bell size={13} aria-hidden="true" />
            </div>
          </div>

          <div className="px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-[20px] leading-none font-semibold tracking-[-0.035em] text-ink">
                    October run
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-paper-deep px-2 py-0.5 text-[9px] font-medium text-ink/50">
                    <span className="size-1 rounded-full bg-ink/30" /> Draft
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] text-ink/50">24 recipients · created by Lena Vogt</p>
              </div>
              <a
                href="#/app/runs/r-oct"
                className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 text-[10px] font-semibold text-white transition-colors hover:bg-brand-deep"
              >
                Continue run <ArrowUpRight size={11} />
              </a>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                ["Batch total", "148,200.00", "ADA"],
                ["Recipients", "24", "3 bases"],
                ["Approvals", "2 / 3", "1 waiting"],
              ].map(([k, v, sub]) => (
                <div key={k} className="rounded-lg border border-line/80 bg-[#fdfdfb] px-3 py-2.5">
                  <p className="text-[9px] text-ink/50">{k}</p>
                  <p className="amount mt-1.5 text-[17px] leading-none font-medium text-ink">{v}</p>
                  <p className="mt-1 text-[8.5px] text-ink/30">{sub}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 overflow-hidden rounded-lg border border-line/80">
              <div className="flex items-center justify-between border-b border-line/70 bg-[#fbfbf7] px-3 py-2">
                <p className="text-[10px] font-semibold text-ink">Recipients</p>
                <span className="text-[9px] text-ink/50">24 total</span>
              </div>
              {batch.map((p, i) => (
                <div
                  key={p.name}
                  className="flex items-center gap-2.5 border-b border-line/60 px-3 py-[7px] last:border-0"
                  style={{ animation: `panel-in 480ms cubic-bezier(.16,1,.3,1) ${120 + i * 60}ms both` }}
                >
                  <Avatar initials={p.initials} tint={p.tint} size={22} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] font-semibold text-ink">{p.name}</p>
                    <p className="truncate text-[8px] text-ink/50">{p.kind} · {p.basis}</p>
                  </div>
                  <p className="hidden font-mono text-[8px] text-ink/30 sm:block">{p.wallet}</p>
                  <p className="w-[62px] text-right font-mono text-[9.5px] font-medium text-ink tabular-nums">
                    {p.amount}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* right rail */}
        <aside className="hidden w-[190px] shrink-0 border-l border-line/80 bg-[#fbfbf7] px-3.5 py-4 lg:block">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold text-ink">Approval</p>
            <span className="text-[9px] text-ink/50">2 of 3</span>
          </div>
          <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-ink/[0.07]">
            <div className="h-full w-2/3 rounded-full bg-brand" />
          </div>

          <div className="mt-3 space-y-2 border-b border-line/70 pb-3">
            {signers.map((s) => (
              <div key={s.name} className="flex items-center gap-2">
                <Avatar initials={s.initials} tint={s.tint} size={20} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[9px] font-semibold text-ink">{s.name}</p>
                  <p className="text-[7.5px] text-ink/50">{s.role}</p>
                </div>
                {s.done ? (
                  <span className="flex size-4 items-center justify-center rounded-full bg-mint text-brand">
                    <Check size={8} strokeWidth={3.5} />
                  </span>
                ) : (
                  <span className="text-[7.5px] text-ink/30">waiting</span>
                )}
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-lg border border-line/80 bg-white p-2.5">
            <p className="text-[8px] text-ink/50">Funding wallet</p>
            <p className="mt-1 font-mono text-[8px] text-ink/58">addr1q…q7k</p>
            <p className="amount mt-1 text-[13px] leading-none font-medium text-ink">152,430</p>
            <p className="mt-1.5 flex items-center gap-1 text-[7.5px] text-accent">
              <Check size={8} strokeWidth={3} /> covers total + fee
            </p>
          </div>

          <div className="mt-2 rounded-lg border border-dashed border-line p-2.5">
            <p className="text-[8px] text-ink/50">Settlement</p>
            <p className="mt-1 text-[8.5px] leading-[1.5] text-ink/55">
              Receipt appears once the batch settles.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
