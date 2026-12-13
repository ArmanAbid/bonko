# Bonko — payroll on Cardano

Bonko pays a team in ADA from a Cardano wallet or from a shared treasury. This
document is the human-readable statement of intent for the on-chain part: the
treasury validators, the payroll rule they enforce, and the transactions that
use them. If the code disagrees with this file, one of them is wrong.

The direct payout path — one wallet, many ADA outputs — is ordinary Cardano and
runs no validator. The treasury path adds an on-chain policy so a company can
hold its payroll float in a script that its people, not a single key, release.

## Actors

| Actor | Holds | Can |
|---|---|---|
| **Payer** | A CIP-30 wallet key | Build, sign and submit payments; deploy and fund a treasury |
| **Admin** | The payer's key hash, fixed at deployment | Rewrite the treasury's spender/depositor maps; close the treasury |
| **Member** | A verification key hash listed in the treasury config | Count toward the M-of-N signature floor on a spend |
| **Recipient** | Any key-controlled Cardano address | Receive ADA |
| **Backend** | No keys | Build unsigned transactions, remember the deployment, relay signatures |

The backend never holds a key. It returns unsigned CBOR; the wallet signs it in
the browser; the backend checks the signed body hash and submits it.

## Assets

| Asset | Unit | Purpose |
|---|---|---|
| **Settings NFT** | `settingsPolicyId + 73657474696e6773` (`"settings"`) | One per deployment; identifies the Settings UTxO that holds the wallet configuration |
| **Treasury NFT** | `treasuryPolicyId + treasuryTokenName` (default `424f4e4b4f`, `"BONKO"`) | One per treasury; lives in the treasury UTxO and identifies it on every spend |
| **ADA** | lovelace | The only value a payroll run may move out of the treasury |

Both NFTs are minted one-shot: the minting policy is parameterised by a seed
`OutputReference`, so the policy can only ever mint once. The treasury's
payment credential is the smart-wallet script hash, which is also the policy id
of its NFT.

## Validators

Every validator is compiled by the on-chain component and published in
`blueprint/plutus.json`. Script names and parameter order are the ABI the
off-chain code binds to; changing either is a breaking change.

### `settings` (forked from IOG ContractsLibrary v0.2.0)

The reference Settings validator: a governance record with propose/apply
authorities and a delay between them.

- **Parameters:** `seed_utxo: OutputReference`, `propose_auth: Credential`,
  `apply_auth: Credential`, `apply_delay: Int`,
  `settings_token_name: AssetName`.
- **Datum:** `SettingsDatum` — the wallet configuration: `members` (key hashes),
  `threshold`, and the `spenders`/`depositors` maps of delegated scripts.
- **Redeemers:** `MintRedeemer` for the one-shot NFT mint; `SpendRedeemer`
  (`Propose` / `Apply`) for updates.
- **Rules:** the mint may only create the one NFT at the seed; a spend must be
  authorised by the matching authority and honour `apply_delay`. Bonko
  deploys both authorities as the admin key and uses the reference datum
  validation (`fn(_) { True }`), so the shape of the config is fixed by the
  treasury, not by the Settings script.
- **Deployment:** `propose_auth == apply_auth == admin`, `apply_delay` default
  60 s.

### `smart_wallet` (forked from IOG ContractsLibrary v0.2.0)

The treasury itself: an NFT-bearing UTxO whose datum names the scripts allowed
to spend and deposit.

- **Parameters:** `seed_utxo: OutputReference`, `settings_policy: PolicyId`,
  `settings_token_name: AssetName`, `wallet_token_name: AssetName`,
  `admin: Credential`.
- **Datum:** `WalletDatum` — `spenders` and `depositors` maps of script
  credentials.
- **Redeemers:** `Mint` (create), `Spend`, `Deposit`,
  `UpdatePermissions`, `Close`, plus `Burn` for the NFT.
- **Rules:**
  - `Mint` creates exactly the one treasury NFT at the seed and registers the
    initial spender scripts.
  - `Spend` requires at least `threshold` of the configured `members` to sign
    **and** every delegated spender script in the datum to be invoked by a
    withdraw-0; the wallet continues with its NFT and does not gain value.
  - `Deposit` lets a listed depositor add funds without changing the config.
  - `UpdatePermissions` is admin-only and rewrites the datum in place.
  - `Close` is admin-only: burn the NFT, release the funds, unregister the
    delegated scripts.

### `payroll_policy` (Bonko)

The composite spender registered as the treasury's `spenders` entry. It turns
the generic smart wallet into a payroll wallet.

- **Parameters:** `wallet: Credential` (the treasury script credential),
  `wallet_token_name: AssetName`, `max_outflow: Lovelace`, `max_fee: Lovelace`.
- **Redeemer:** `Data` (ignored; the rule reads the transaction).
- **Registration (`publish`):** only with positive caps and a well-formed
  stateless datum, through the library's delegated-withdrawal framework.
- **Spend (`withdraw`):** all of the following must hold:
  1. `max_outflow > 0` and `max_fee > 0`;
  2. **spending limit** — the treasury's net ADA outflow this transaction is
     at most `max_outflow` (`within_lovelace_spending_limit`, reused from the
     library);
  3. **fee cap** — the transaction fee is at most `max_fee`
     (`fee_within_cap`, reused from the library);
  4. **payout shape** — every output is either the treasury's own continuation
     or a payroll payment: a key-controlled address with positive ADA and no
     other assets (`only_payroll_outputs`). Tokens cannot leave through a
     payroll run, and a run cannot pay a script address that re-locks funds.
- **`else`:** always fails, so no other purpose can run the script.

The spend rule deliberately composes the library predicates rather than
reimplementing them; only the ADA-only, key-recipient output rule is Bonko's.

### Optional spender validators (forked, shipped but unused by default)

`fee_cap`, `lovelace_spending_limit` and `full_recipient_allow_list` are the
library's reference delegated spenders, compiled so a deployment can register
them alongside or instead of `payroll_policy`. Each is parameterised by the
treasury credential and NFT name; the allow list also takes a
`List<Address>`. They are registered through the same `publish`/`withdraw`
delegated-withdrawal pattern.

## Transactions

### Direct payout (no validator)

Inputs: payer UTxOs. Outputs: one ADA output per recipient, plus change back to
the payer. Signed by the payer. This is the critical path: it needs no
deployment, no NFT and no reference input. Recipients are checked off-chain
(address parses, positive amount, no duplicate) but nothing is enforced on
chain beyond ordinary ledger rules.

### Deploy treasury

Inputs: the Settings seed UTxO and the treasury seed UTxO (two distinct payer
UTxOs), plus collateral and fee. Mint: the Settings NFT and the treasury NFT,
one each. Outputs: the Settings UTxO with its datum, the treasury UTxO with the
`WalletDatum` naming `payroll_policy` as its spender. Effects: the deployment
record becomes `pending`, then `active` once the transaction is submitted.

The two seeds must be distinct UTxOs; the backend requires at least three payer
UTxOs so a third, fee-bearing UTxO remains after the two seeds are spent.

### Fund treasury

Inputs: the treasury UTxO and payer UTxOs. Output: the treasury UTxO with more
ADA, same datum and NFT. Uses the smart wallet's `Deposit` action; with no
depositor scripts registered, the base wallet rule checks the continuation.

### Payroll spend

Inputs: the treasury UTxO, the Settings reference UTxO, collateral, and enough
payer UTxOs to cover the fee. Reference input: the deployed scripts. Withdraw-0:
`payroll_policy` (which calls the library rules above). Required signers: at
least `threshold` member key hashes; the payer is placed first so the
transaction always has a witness. Outputs: one ADA output per recipient, and a
continuation output at the treasury address holding the remaining ADA and the
NFT. The fee is paid by the signer's wallet, not the treasury, so it does not
count against the spending limit.

The treasury path assumes an **ADA-only payer wallet**: `only_payroll_outputs`
checks every output, including change, and change carrying native tokens would
not be a payroll output. A wallet with tokens must use the direct path until
the rule is extended.

### Close treasury

Inputs: the treasury UTxO. Mint: burn the treasury NFT (`-1`). Withdraw-0:
unregister `payroll_policy`. Signed by the admin. Outputs: the remaining ADA
back to the admin's address. The deployment record becomes `closed`.

### Update permissions

Admin-only spend of the treasury UTxO with `UpdatePermissions`, replacing the
`WalletDatum`. Wired through the off-chain library but not exposed by the
backend UI; a redeploy is the supported path today.

## Invariants

1. **One NFT each.** The Settings and treasury NFTs are minted exactly once,
   at their seed UTxOs, and the treasury NFT stays in the treasury UTxO across
   spends and deposits.
2. **Quorum before money.** A treasury spend needs at least `threshold` member
   signatures **and** every registered spender script to pass.
3. **Bounded spend.** A single payroll spend moves at most `max_outflow`
   lovelace net out of the treasury.
4. **Bounded fee.** A treasury transaction pays at most `max_fee` lovelace in
   fees, so a quorum cannot drain the wallet through fees.
5. **ADA only, keys only.** Payroll outputs carry ADA and nothing else, to
   key-controlled addresses; the treasury continuation is the sole exception.
6. **No key custody.** Keys stay in the user's CIP-30 wallet. The backend sees
   an address, unsigned CBOR, and a witness set.
7. **Body integrity.** The backend refuses a signature whose transaction body
   hash differs from the one it built.
8. **Blueprint is the contract.** Scripts are derived from
   `blueprint/plutus.json` at runtime. If a rebuild changes the deployed script
   hash, the deployment is rejected rather than silently spending from a
   different script.

## Known limits

- Recipients are not allow-listed by default; the optional
  `full_recipient_allow_list` spender is compiled but not registered.
- The payroll policy is stateless: it checks value and shape, not whether a
  recipient "deserves" a payment. Approval is the company's job, recorded
  off-chain.
- No payroll data is written to transaction metadata.
- The treasury spend path needs ADA-only payer change (see above).
- Governance (`Propose`/`Apply`) is available on-chain but the backend launches
  Settings with a single admin and does not yet expose delayed updates.
