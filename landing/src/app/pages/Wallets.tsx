import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Copy, KeyRound, ShieldCheck, Wallet } from "lucide-react";
import { Avatar } from "../../components/ui";
import { Btn, Field, Modal, Money, Panel, PanelHead } from "../kit";
import { lineNet, money, policyLabel, shortDate, useApp } from "../store";

export function Wallets() {
  const { state, deposit, withdraw, setThreshold } = useApp();
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState<null | "deposit" | "withdrawal">(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const { wallet } = state;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const committed = state.runs
    .filter((r) => r.status !== "settled")
    .reduce((s, r) => s + r.lines.reduce((n, l) => n + lineNet(l), 0), 0);
  const available = Math.max(0, Math.round((wallet.balance - committed) * 100) / 100);
  const numeric = Number(amount);
  const overdraw = sheet === "withdrawal" && numeric > available;
  const valid = Number.isFinite(numeric) && numeric > 0 && !overdraw;

  const openSheet = (kind: "deposit" | "withdrawal") => {
    setSheet(kind);
    setAmount("");
    setNote("");
  };

  const submit = () => {
    if (!valid) return;
    if (sheet === "deposit") deposit(numeric, note);
    else withdraw(numeric, note);
    setSheet(null);
  };

  // Manual moves plus the history the workspace already has.
  const activity = [
    ...(wallet.activity ?? []).map((e) => ({
      id: e.id,
      label: e.kind === "deposit" ? "Deposit" : "Withdrawal",
      meta: e.note || (e.kind === "deposit" ? "Added to wallet" : "Taken out"),
      amount: e.kind === "deposit" ? e.amount : -e.amount,
      at: e.at,
    })),
    ...state.runs
      .filter((r) => r.status === "settled" && r.tx)
      .map((r) => ({
        id: `run-${r.id}`,
        label: r.name,
        meta: `${r.lines.length} recipients`,
        amount: -r.lines.reduce((n, l) => n + lineNet(l), 0),
        at: r.tx!.at,
      })),
    ...state.solo.map((p) => ({
      id: `solo-${p.id}`,
      label: p.name,
      meta: "One-off payment",
      amount: -p.amount,
      at: p.tx.at,
    })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 6);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
          Wallets & policy
        </h1>
        <p className="mt-1.5 text-[12.5px] text-ink/58">
          One funding wallet, one approval rule. Keys never touch Bonko.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Wallet size={14} className="text-ink/55" />
              <h2 className="text-[13px] font-semibold text-ink">Funding wallet</h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md bg-mint/50 px-2 py-1 text-[11px] font-semibold text-brand">
              <Check size={10} strokeWidth={3} /> Connected
            </span>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-[11.5px] text-ink/58">Available balance</p>
            <p className="font-serif mt-1 text-[38px] leading-none tracking-[-0.02em] text-ink">
              <Money value={wallet.balance} />
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-paper-soft px-3 py-2">
              <span className="font-mono text-[10.5px] break-all text-ink/55">{wallet.address}</span>
              <Btn
                size="sm"
                variant="quiet"
                className="ml-auto"
                onClick={copy}
                icon={copied ? <Check size={12} /> : <Copy size={12} />}
              >
                {copied ? "Copied" : "Copy"}
              </Btn>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["Committed", `${money(committed)}`, "open runs"],
                ["Available", `${money(Math.max(0, wallet.balance - committed))}`, "not yet promised"],
                ["Network fee", "0.17", "per settlement"],
              ].map(([label, value, note]) => (
                <div key={label} className="rounded-lg border border-line/80 px-3 py-2.5">
                  <p className="text-[11px] text-ink/55">{label}</p>
                  <p className="mt-1 text-[14px] font-semibold tabular-nums text-ink">{value}</p>
                  <p className="mt-0.5 text-[10.5px] text-ink/50">{note}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Btn size="sm" variant="primary" onClick={() => openSheet("deposit")}>
                Deposit ADA
              </Btn>
              <Btn
                size="sm"
                onClick={() => openSheet("withdrawal")}
                disabled={available <= 0}
                title={available <= 0 ? "Everything in the wallet is committed to open runs" : undefined}
              >
                Withdraw
              </Btn>
            </div>
            <p className="mt-2.5 text-[11px] leading-[1.5] text-ink/50">
              Demo wallet — deposits and withdrawals change the sample balance in this workspace,
              never on chain. Withdrawals are capped at the uncommitted balance.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title="Approval policy"
            meta={policyLabel(wallet.policy)}
            action={
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/58">
                <ShieldCheck size={12} /> Enforced
              </span>
            }
          />
          <ul className="divide-y divide-line/60">
            {wallet.policy.signers.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <Avatar initials={s.initials} tint={s.tint} size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-ink">{s.name}</p>
                  <p className="text-[11px] text-ink/55">{s.role}</p>
                </div>
                <span className="font-mono text-[10px] text-ink/30">
                  {s.id.replace("s", "key-")}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line/70 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-ink/60">Signatures required</span>
              <div className="flex items-center gap-0.5 rounded-lg border border-line bg-paper-soft p-0.5">
                {Array.from({ length: wallet.policy.signers.length }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setThreshold(n)}
                    aria-pressed={wallet.policy.threshold === n}
                    className={`size-6 rounded-md text-[11.5px] font-semibold transition-colors ${
                      wallet.policy.threshold === n
                        ? "bg-white text-brand shadow-[0_1px_2px_rgba(15,26,21,0.06)]"
                        : "text-ink/55 hover:text-ink/70"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 flex items-start gap-2 text-[11px] leading-[1.5] text-ink/58">
              <KeyRound size={12} className="mt-0.5 shrink-0" />
              {wallet.policy.signers.length <= 1
                ? "One key signs and settles. Add approvers in Settings if you need a multisig."
                : "Each signer uses their own wallet. Bonko stores the policy and the signature record, never the keys."}
            </p>
          </div>
        </Panel>
      </div>

      <Panel className="overflow-hidden">
        <PanelHead
          title="Wallet activity"
          meta={`${activity.length ? `${activity.length} recent` : "Nothing yet"}`}
        />
        {activity.length === 0 ? (
          <p className="px-4 py-6 text-center text-[12px] text-ink/55">
            Deposits, withdrawals and settlements will show up here.
          </p>
        ) : (
          <ul className="divide-y divide-line/60">
            {activity.map((row) => (
              <li key={row.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full ${
                    row.amount >= 0 ? "bg-mint/60 text-brand" : "bg-ink/[0.05] text-ink/58"
                  }`}
                >
                  {row.amount >= 0 ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-ink">{row.label}</p>
                  <p className="truncate text-[10.5px] text-ink/55">{row.meta}</p>
                </div>
                <span className="shrink-0 text-right">
                  <span
                    className={`block text-[12px] font-semibold tabular-nums ${
                      row.amount >= 0 ? "text-brand" : "text-ink/70"
                    }`}
                  >
                    {row.amount >= 0 ? "+" : "−"}
                    {money(Math.abs(row.amount))}
                  </span>
                  <span className="block text-[10px] text-ink/50">
                    {row.at.length > 10 ? shortDate(row.at) : shortDate(`${row.at}T09:00:00`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelHead title="How a settlement works" meta="Cardano, in three steps" />
        <div className="grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
          {[
            ["Build", "Every recipient becomes one output. Bonko checks the batch against your balance before anything is signed."],
            ["Sign", "Your policy decides how many signatures are needed. Each one comes from a signer's own wallet."],
            ["Settle", "One transaction pays everyone. The receipt carries the hash, block and fee for your books."],
          ].map(([title, body], i) => (
            <div key={title} className="rounded-lg border border-line/80 bg-paper-soft p-3.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
                {i + 1}
              </span>
              <p className="mt-2.5 text-[12.5px] font-semibold text-ink">{title}</p>
              <p className="mt-1 text-[11.5px] leading-[1.5] text-ink/58">{body}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Modal
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === "deposit" ? "Deposit ADA" : "Withdraw ADA"}
        description={
          sheet === "deposit"
            ? "Adds sample ADA to the funding wallet."
            : `You can take out up to ${money(available)} ADA right now.`
        }
        footer={
          <>
            <Btn size="sm" onClick={() => setSheet(null)}>
              Cancel
            </Btn>
            <Btn size="sm" variant="primary" disabled={!valid} onClick={submit}>
              {sheet === "deposit" ? "Add to wallet" : "Withdraw"}
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <Field
            label="Amount (ADA)"
            inputMode="decimal"
            placeholder="5,000"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          />
          <div className="flex flex-wrap gap-1.5">
            {(sheet === "deposit" ? [1000, 5000, 10000] : [500, 1000]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(String(v))}
                className="h-7 rounded-md border border-line bg-white px-2.5 text-[11.5px] font-medium text-ink/60 transition-colors hover:border-ink/20 hover:text-ink"
              >
                {money(v)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAmount(String(sheet === "deposit" ? 25000 : available))}
              className="h-7 rounded-md border border-line bg-white px-2.5 text-[11.5px] font-medium text-ink/60 transition-colors hover:border-ink/20 hover:text-ink"
            >
              {sheet === "deposit" ? "25,000" : `Max ${money(available)}`}
            </button>
          </div>
          <Field
            label="Note (optional)"
            placeholder={sheet === "deposit" ? "Treasury top-up" : "Moved to cold storage"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex items-center justify-between rounded-lg border border-line bg-paper-soft px-3 py-2.5 text-[11.5px]">
            <span className="text-ink/58">Balance after</span>
            <span className={`font-semibold tabular-nums ${overdraw ? "text-[#9a3b2f]" : "text-ink"}`}>
              {money(
                Math.max(
                  0,
                  wallet.balance + (sheet === "deposit" ? numeric || 0 : -(numeric || 0)),
                ),
              )}{" "}
              ADA
            </span>
          </div>
          {overdraw && (
            <p className="text-[11px] text-[#9a3b2f]">
              That&apos;s more than the {money(available)} ADA not already committed to open runs.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
