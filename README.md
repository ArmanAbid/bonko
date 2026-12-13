# bonko

The product behind the Bonko site: a payment workspace for Cardano. Build a
payment run, review it, approve it with a CIP-30 wallet, settle it, and keep the
receipt. See the top-level `README.md` for the business model and the site.

Started from [`cardano-init`](https://github.com/input-output-hk/cardano-init)
and keeps its interface contract: the on-chain build produces
`blueprint/plutus.json`, and every component reads chain settings from `.env`.

#Team

Solo

## Run it

The repo holds the app (this folder) and the marketing site in `landing/`,
which has its own `package.json` and runs with Bun. `bonko-deck.pdf` is the
short pitch deck.

```bash
(cd off-chain && npm ci && npm run build)                 # transaction builders
(cd backend  && npm ci)                                   # the service
(cd frontend && npm ci && VITE_BONKO_API=/ npm run build) # the app
node serve-preview.mjs                                    # http://localhost:3000
```

`serve-preview.mjs` serves the built app and starts the backend itself. If a
package is missing it names the command to run.

Open `#/login`, create a workspace, add people, then connect a CIP-30 wallet in
**Wallets**. Chain settings live in `.env`: `CARDANO_NETWORK=preprod` and public
Koios unless `KOIOS_TOKEN` or `UTXO_RPC_URL` is set.

## Checks

```bash
node scripts/smoke-api.mjs       # 14 read-only API checks
node scripts/check-approval.mjs  # approval dialog + wallet signData (needs Playwright)
node scripts/check-balance.mjs   # wallet ADA: own total, address sum, wrong network
(cd on-chain && aiken check)     # 5 checks, 0 errors
(cd backend  && npm test)        # service, deployment, confirmations
(cd frontend && npm test)        # dates, batching, confirmation labels
```

## How it is put together

| Path | What's in it |
| --- | --- |
| `frontend/` | React app: runs, approvals, CSV import, wallets, settings |
| `backend/` | HTTP service, JSON state file, chain reads, confirmations |
| `off-chain/` | Mesh builders for direct payouts and treasury transactions |
| `on-chain/` | Aiken validators: treasury wallet, settings, payroll policy |
| `scripts/` | The checks above |
| `landing/` | Marketing site (React + Vite + Tailwind, Bun) |

Payments are built in the backend, signed in the browser by the wallet, and
submitted back. The backend never holds a key.

## Real vs not

Real: wallet signing, approval quorum, batching, CSV import, balance reads,
transaction confirmations.

Not real yet: accounts (sign-in is a local gate), a database (state is one JSON
file), mainnet and fees.

Not shipped: the treasury. Its validators compile and its transactions are
built, but it is shown in the app as "Soon" — nothing has been deployed or
audited, so payments go from the connected wallet.
