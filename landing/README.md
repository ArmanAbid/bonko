# Bonko

A payment workspace for Cardano. Build a payroll-style payment run, review it,
approve it, settle it from your own wallet — and get a receipt with the
transaction hash, block and confirmation depth.

This is an MVP: it runs on Preprod, it has no accounts and no database, and it
takes no fee.

## What you can do

- Add people with a wallet address and a default amount; group them into teams.
- Build a run from everyone, one team, or a CSV, then adjust lines or bonus and
  deduct per person.
- Approve a run with a CIP-30 wallet. One key counts once, so a single wallet
  cannot fill two seats of a 2-of-3 policy.
- Settle. Large runs are split into transactions of ten outputs and submitted in
  order; the run only settles when every batch lands.
- Read the receipt: hash, block, confirmations, fee. A hash still in the mempool
  says so, and an unreachable provider says "unknown" instead of zero.
- *(Coming soon)* Pay from an on-chain treasury instead of a wallet: a smart
  wallet whose policy only releases ADA to key-controlled recipients, under a
  spend cap and a fee cap. The contracts compile; nothing is deployed.

Schedules and balance display work. The treasury panel is marked "Soon": the
contracts compile and the transactions are wired, but nothing has been deployed
or audited. Deposit/withdraw is also "Soon" — you move ADA in your wallet app.

## How to run it

The marketing site and the app are separate. In this repo the site is the root
and the app is `bonko/`; the download archive names them `landing/` and
`product/`.

**The app** (Node 20+, `npm`):

```bash
cd bonko
(cd off-chain && npm ci && npm run build)                 # transaction builders
(cd backend  && npm ci)                                   # the service
(cd frontend && npm ci && VITE_BONKO_API=/ npm run build) # the app
node serve-preview.mjs                                    # http://localhost:3000
```

`serve-preview.mjs` serves the built app and starts the backend itself. If a
package was not installed it says which command is missing.

To point it at a wallet, open `#/login`, create a workspace, open **Wallets** and
connect a CIP-30 wallet on Preprod. Chain settings live in `.env`
(`CARDANO_NETWORK=preprod`, public Koios by default).

**The site:**

```bash
bun install
bun run dev     # http://localhost:5173
bun run build   # typecheck + production build
```

## How it makes money

The product is software, not a custodian: Bonko never holds funds and a
settlement goes from the customer's wallet to the recipient. That shapes the
business model.

- **Workspace subscription.** Teams pay per workspace, by size and by what they
  need — approver seats, team scoping, schedules, export. A single person paying
  a few people stays free.
- **A fee on settled volume.** A few basis points on payouts, paid by the
  business, not the recipient. This is where the unit economics come from, and
  it only works if settlement is cheaper than a bank rail.
- **Treasury and policy, sold to larger customers.** Approval thresholds, spend
  caps and audit receipts are the things finance teams actually buy. Self-hosted
  or managed, with support.

**No fee is implemented.** Nothing in this MVP charges, routes or withholds
anything; there is no billing code. The model above is a plan, and the code is
deliberately structured so a fee can be added at the treasury or batch level
later rather than by touching the wallet flow.

## What is not built

No real accounts or passwords, no database (state is one JSON file), no
mainnet, no card or fiat off-ramp, and no fee. Contracts pass `aiken check`
(5 checks, 0 errors) but have not been deployed or audited, and no settlement has
been run with a funded wallet here.

## Layout

| Path | What's in it |
| --- | --- |
| `src/` | Marketing site: hero, scroll sections, mock product window |
| `bonko/frontend` | The app (React + TypeScript + Tailwind) |
| `bonko/backend` | HTTP service, JSON store, chain access |
| `bonko/off-chain` | Transaction builders for the treasury and payroll |
| `bonko/on-chain` | Aiken validators for the treasury and payroll policy |
| `bonko/scripts` | Runnable checks: API smoke, approvals, wallet balance |
