//// Bonko payroll policy — a delegated `smart_wallet` spender (withdraw-0).
////
//// This is the on-chain payroll rule. It is registered in the treasury's
//// `spenders` map and runs on every spend, in addition to the base M-of-N
//// signature floor read from the Settings instance. It enforces:
////
////   1. net ADA outflow below `max_outflow` (a per-spend treasury cap);
////   2. transaction fee at most `max_fee` (so a quorum cannot burn funds);
////   3. every payment is ADA-only and goes to a key-controlled address.
////
//// It is built on IOG ContractsLibrary's delegated-withdrawal framework and
//// predicate modules, and composes them rather than reimplementing them.

use cardano/address.{Credential, Script}
use cardano/assets.{AssetName, Lovelace}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use bonko/payroll.{payroll_spend_rule}
use contracts_library/smart_wallet/withdrawal

validator payroll_policy(
  wallet: Credential,
  wallet_token_name: AssetName,
  max_outflow: Lovelace,
  max_fee: Lovelace,
) {
  publish(_redeemer: Data, certificate: Certificate, self: Transaction) {
    withdrawal.reference_publish(
      certificate,
      self,
      wallet,
      wallet_token_name,
      withdrawal.Spender,
      fn(d) {
        and {
          withdrawal.stateless_data_valid(d),
          max_outflow > 0,
          max_fee > 0,
        }
      },
    )
  }

  withdraw(_redeemer: Data, account: Credential, self: Transaction) {
    expect Script(own_hash) = account
    withdrawal.reference_withdraw(
      self,
      wallet,
      wallet_token_name,
      own_hash,
      withdrawal.Spender,
      fn(t) {
        payroll_spend_rule(t, wallet, wallet_token_name, max_outflow, max_fee)
      },
    )
  }

  else(_) {
    fail
  }
}
