import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Send, Wallet, Zap } from "lucide-react";
import { Btn, Field, LinkBtn, Money, Panel, PanelHead, Select } from "../kit";
import { TODAY, isCardanoAddress, longDate, money, policyLabel, useApp } from "../store";
import { PayDialog } from "../PayDialog";
import { adaFromLovelace } from "../../lib/api";
import { useChain, useSpendable } from "../chain";

const FEE = 0.16;

export function QuickPay() {
  const { state, paySolo } = useApp();
  const { wallet: connected } = useChain();
  const [payee, setPayee] = useState("new");
  const [name, setName] = useState("");
  const [wallet, setWallet] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [sentId, setSentId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);

  const sent = state.solo.find((p) => p.id === sentId);
  const value = Number(amount);
  // null means the connected wallet's balance could not be read.
  const spendable = useSpendable(state.wallet.address ? state.wallet.balance : null).value;
  const balanceAfter =
    spendable === null ? null : spendable - (Number.isFinite(value) ? value : 0);

  const valid =
    spendable !== null && isCardanoAddress(wallet) && value > 0 && value + FEE <= spendable;

  const soloTotal = state.solo.reduce((s, p) => s + p.amount, 0);
  const soloYear = useMemo(
    () =>
      state.solo
        .filter((p) => p.at.startsWith(TODAY.slice(0, 4)))
        .reduce((s, p) => s + p.amount, 0),
    [state.solo],
  );

  const choosePayee = (id: string) => {
    setPayee(id);
    const person = state.people.find((p) => p.id === id);
    if (person) {
      setName(person.name);
      setWallet(person.wallet);
      setAmount(String(person.defaultAmount));
      setMemo(person.basis);
    } else {
      setName("");
      setWallet("");
      setAmount("");
      setMemo("");
    }
  };

  const send = () => {
    if (!valid) return;
    setPaying(true);
  };

  const copyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink md:text-[30px]">
            Quick pay
          </h1>
          <p className="mt-1.5 text-[12.5px] text-ink/58">
            One transfer to any Cardano wallet. No run, no approval round.
          </p>
        </div>
        <LinkBtn href="#/app/runs" variant="quiet" size="sm">
          Batch run instead <ArrowUpRight size={12} />
        </LinkBtn>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-4">
          {sent && (
            <Panel className="border-brand/25 bg-mint/25 p-4">
              <div className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                  <Check size={15} strokeWidth={3} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-ink">
                    {money(sent.amount)} ADA sent to {sent.name}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-ink/50">
                    One signature · fee {sent.tx.fee} ADA · block{" "}
                    {sent.tx.block > 0 ? sent.tx.block.toLocaleString("en-US") : "pending"}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10.5px] text-ink/55">
                      {sent.tx.hash.slice(0, 10)}…{sent.tx.hash.slice(-4)}
                    </span>
                    <Btn
                      size="sm"
                      variant="quiet"
                      onClick={() => copyHash(sent.tx.hash)}
                      icon={copied ? <Check size={11} /> : <Copy size={11} />}
                    >
                      {copied ? "Copied" : "Copy hash"}
                    </Btn>
                    <Btn size="sm" variant="quiet" onClick={() => setSentId(null)}>
                      Send another
                    </Btn>
                  </div>
                </div>
              </div>
            </Panel>
          )}

          <Panel className="overflow-hidden">
            <PanelHead
              title="New transfer"
              meta="Paid from the funding wallet"
              action={
                <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/55">
                  <Zap size={12} /> Instant
                </span>
              }
            />
            <div className="space-y-3 p-4">
              <Select
                label="Pay to"
                value={payee}
                onChange={choosePayee}
                options={[
                  { value: "new", label: "Someone new" },
                  ...state.people
                    .filter((p) => !p.archived)
                    .map((p) => ({ value: p.id, label: `${p.name} — ${p.role}` })),
                ]}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Name (optional)"
                  placeholder="Podcast edit"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Field
                  label="Amount (ADA)"
                  inputMode="decimal"
                  placeholder="450"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </div>

              <Field
                label="Wallet address"
                placeholder="addr1q…"
                value={wallet}
                onChange={(e) => setWallet(e.target.value)}
                hint="A Cardano address on the same network as the backend."
              />

              <Field
                label="Memo"
                placeholder="What is this for?"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />

              <div className="rounded-lg border border-line bg-paper-soft px-3 py-2.5 text-[11.5px]">
                <div className="flex justify-between">
                  <span className="text-ink/58">Amount</span>
                  <span className="tabular-nums text-ink/75">{money(value || 0)} ADA</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-ink/58">Network fee</span>
                  <span className="tabular-nums text-ink/75">{FEE.toFixed(2)} ADA</span>
                </div>
                <div className="mt-1.5 flex justify-between border-t border-line/70 pt-1.5">
                  <span className="text-ink/58">Wallet after</span>
                  <span
                    className={`tabular-nums font-medium ${
                      balanceAfter !== null && balanceAfter < 0 ? "text-[#9a3b2f]" : "text-ink"
                    }`}
                  >
                    {balanceAfter === null ? "—" : `${money(balanceAfter)} ADA`}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Btn variant="primary" size="md" disabled={!valid} onClick={send} icon={<Send size={13} />}>
                  Send {value > 0 ? `${money(value)} ADA` : "payment"}
                </Btn>
                <span className="text-[11px] text-ink/50">
                  {spendable === null
                    ? "Wallet balance unavailable — check the connection in Wallets."
                    : value > 0 && value + FEE > spendable
                      ? "Not enough in the funding wallet."
                      : state.wallet.policy.signers.length <= 1
                        ? "Signed with your single key. No extra approval round."
                        : `Signed with your key. One-off transfers skip the ${policyLabel(state.wallet.policy)} approval.`}
                </span>
              </div>
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          <Panel className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold text-ink">
                {connected ? "Connected wallet" : "Funding"}
              </p>
              <Wallet size={14} className="text-ink/30" />
            </div>
            <p className="font-serif mt-2 text-[28px] leading-none tracking-[-0.02em] text-ink tabular-nums">
              {spendable === null ? (
                <span className="text-ink/35">—</span>
              ) : (
                <Money value={spendable} />
              )}
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink/50">
              {connected
                ? `${connected.address.slice(0, 14)}…${connected.address.slice(-4)}`
                : `${state.wallet.address.slice(0, 14)}…${state.wallet.address.slice(-4)}`}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line/70 pt-3">
              <div>
                <p className="text-[10.5px] text-ink/55">One-offs paid</p>
                <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-ink">
                  {money(soloTotal)}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] text-ink/55">This year</p>
                <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-ink">
                  {money(soloYear)}
                </p>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHead title="Recent one-offs" meta={`${state.solo.length} payments`} />
            {state.solo.length === 0 ? (
              <p className="px-4 py-6 text-center text-[12px] text-ink/55">Nothing sent yet.</p>
            ) : (
              <ul className="divide-y divide-line/60">
                {state.solo.slice(0, 5).map((p) => (
                  <li key={p.id} className="flex items-start gap-2.5 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-ink">{p.name}</p>
                      <p className="truncate text-[10.5px] text-ink/55">
                        {p.memo || p.wallet} · {longDate(p.at)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-ink/75">
                      {money(p.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <p className="text-[11.5px] leading-[1.5] text-ink/50">
        One-offs are for invoices, bounties and refunds. Recurring people belong in a run, where
        every batch is checked and approved before it settles.
      </p>

      <PayDialog
        open={paying}
        onClose={() => setPaying(false)}
        title="Sign this transfer"
        description={`${money(value)} ADA to ${name.trim() || wallet.slice(0, 14)}`}
        recipients={[{ name: name.trim() || "One-off payment", address: wallet.trim(), ada: String(value) }]}
        onSuccess={(result) => {
          const id = paySolo(
            { name, wallet, amount: value, memo },
            {
              hash: result.submittedHash,
              block: 0,
              fee: adaFromLovelace(result.transaction.fee),
              at: new Date().toISOString(),
            },
          );
          setSentId(id);
        }}
      />
    </div>
  );
}
