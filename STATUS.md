# Bonko — status

Last updated: 13 December 2026 · Preprod only.

Two branches were merged: the one with batching, CSV import and the security
hardening, and the one with the UTxO RPC provider, the payer network check and
treasury discard. Nothing was dropped from either.

## Done and verified here

| Area | What works | How it was checked |
|---|---|---|
| Build | All three packages build from the lockfiles on a clean copy | `npm ci` + build from an extracted archive |
| Payments | Build a run, approve twice, settle; batches of 10 outputs submitted in order | Browser flow with a mock CIP-30 wallet: 26 recipients → 10/10/6, 3 hashes |
| Failure path | A failed batch reports "N of M submitted" and retries only what is left | Forced failure at batch 2, retry, settle |
| CSV import | Parsed in the browser, per-row validation, only addresses sent to the API | Browser flow with good, duplicate and zero-amount rows |
| Approvals | A confirm dialog opens the CIP-30 wallet, which signs the run details; one wallet counts once, so a single key cannot fill two seats of a 2-of-N policy | Mock CIP-30 wallet: `signData` called, approval stored, second approval with the same key refused, two distinct keys promote the run to approved |
| Wallet balance | Reads the wallet's own `getBalance()` (its total across every address), falls back to summing the addresses the wallet reveals, and explains a failed read instead of showing 0 | `check-balance.mjs`: 1,500 ADA from `getBalance`, 3 ADA summed from a second address, wrong network named; header and Home show a dash |
| Confirmations | A receipt reports the inclusion block and depth as `tip − inclusion + 1`; a mempool hash is "not in a block yet"; a provider outage says "unknown" instead of 0 | `backend/test/confirmations.test.ts` (8), live Mainnet hash read 110,473 confirmations |
| Data | No seeded people, runs, schedules or balance: every workspace starts empty, and an unreadable balance renders as an em dash | Browser walk through sign-in → setup → empty Overview |
| Honest labels | UI-only actions are disabled and tagged "Soon" (deposit/withdraw); the sign-in screen says no account is stored | Browser check of Wallets and sign-in |
| Security | Backend reachable only via the preview token; 600 req/min per client | 600 allowed / 150 refused, direct call 401 |
| Privacy | `/api/state` strips `session` on read and write | Backend test covers both paths |
| Treasury | Deploy, fund, spend, close, and now discard a pending deployment | Type-check + route returns 404 when none exists |
| Contract security | Settings value must match the typed shape consumers cast; a threshold change has a one-hour minimum timelock (default 24 h) | `aiken check` 5/0; `applyDelayMs` below the floor is refused |
| Provider | Custom u5c adapter (`off-chain/src/u5c.ts`) for current `cardano.BigInt` amounts | Compiles; not exercised without a key |
| Docs | README with one-command demo and real-vs-stubbed table, 14-check smoke script | `node scripts/smoke-api.mjs` |
| Pitch | 7-slide deck: problem, why us, product, model, vision, close | Visually checked page by page; PDF is 7 widescreen pages |

## Done, but not proven

- **Real Preprod settlement.** No funded wallet or provider keys in this
  environment, so signing and submitting have not run end to end.
- **UTxO RPC provider.** Wired and type-checked, but every run here used public
  Koios. Needs `UTXO_RPC_URL` (and headers if the endpoint wants them).
- **Treasury on chain.** Contracts pass `aiken check` (5/0), but no deploy has
  been signed and submitted.
- **Settings governance.** `propose_auth` and `apply_auth` are the deploying
  admin key, so one key can change the signer threshold after the timelock.
  The delay is the only brake; multisig governance is not implemented.
- **Devnet.** The integration test needs Docker, which is unavailable here.

## Not started

- **Accounts.** Sign-in is a browser-only gate: any 6+ character password opens
  the local workspace, and there is no password store. The sign-in screen says
  so; real accounts are marked coming soon.
- **Manual deposit and withdraw.** The Wallets buttons are disabled and labelled
  "Soon". Moving ADA in or out still means using the wallet app itself; Bonko
  only reads the balance and signs payments.
- **Persistence beyond one machine.** State is a JSON file
  (`backend/data/state.json`); no database, no concurrency control.
- **Mainnet.** No network switching, no fee calibration for mainnet, no audit.
- **Notifications.** Reminders for upcoming runs exist in the UI only; nothing
  sends email.
- **Off-ramp.** Fiat payout is a proposed revenue line, not an integration.

## Next, in order

1. Run one real settlement with a funded Preprod wallet and record the hash.
2. Point `UTXO_RPC_URL` at a u5c endpoint and confirm fees and UTxO amounts are
   sane, then make it the preferred provider.
3. Deploy the treasury on Preprod, fund it, spend once, close it — the discard
   path already handles an abandoned deploy.
4. Replace the sign-in gate with real accounts if the demo goes public.
5. Only then: mainnet, with an audit and a documented key-handling policy.

## Run it

```bash
(cd off-chain && npm ci && npm run build)
(cd backend  && npm ci)
(cd frontend && npm ci && VITE_BONKO_API=/ npm run build)
node serve-preview.mjs        # http://localhost:3000
```

The launcher starts the API on 8787; if that port is held by a stale run it uses
the next free one and says so. Network comes from `CARDANO_NETWORK` in `.env`
(this checkout: `preprod`).

## Check it

```bash
node scripts/smoke-api.mjs     # 14 read-only API checks (needs the preview running)
node scripts/check-approval.mjs # approval dialog + CIP-30 signData, fake wallet
node scripts/check-balance.mjs  # wallet ADA: own total, address sum, wrong network
(cd frontend && npm test)      # batches, CSV, dates, CIP-30 balance decode
(cd backend  && npx vitest run) # 21 service and API tests
```

`check-approval` injects a fake CIP-30 wallet, so it proves the approval opens
the confirm dialog, calls `signData` once, records the signature and refuses a
second approval from the same key. It needs Playwright; point
`PLAYWRIGHT_MODULE` at a Playwright bundle if it is not installed.

`check-balance` uses the same fake-wallet approach. The Wallets balance reads
the wallet's own `getBalance()` first (its total across every address), falls
back to summing the addresses the wallet reveals, and shows a reason instead of
`0` when the wallet is on another network or the read fails.
