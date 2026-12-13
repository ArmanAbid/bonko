//// Bonko payroll policy: the predicates the treasury's delegated spend script
//// enforces on top of the smart wallet's base M-of-N floor.
////
//// The rule is deliberately narrow. A payroll spend may release **ADA only**
//// and only to **key-controlled** recipients. Tokens cannot leave the treasury
//// through a payroll run, and the treasury cannot pay a script address that
//// would re-lock the funds. The treasury's own NFT-bearing continuation output
//// is exempt: it is not a payment.
////
//// The rule composes two predicates reused from IOG ContractsLibrary:
//// `within_lovelace_spending_limit` (net outflow cap) and `fee_within_cap`
//// (fee cap), so a quorum cannot burn the treasury through a fee.

use aiken/collection/list
use aiken/crypto.{ScriptHash, VerificationKeyHash}
use cardano/address.{Credential, Script, VerificationKey}
use cardano/assets.{AssetName, Lovelace}
use cardano/transaction.{NoDatum, Output, Transaction, placeholder}
use contracts_library/smart_wallet/withdrawal_scripts/fee_cap_logic.{
  fee_within_cap, params_valid,
}
use contracts_library/smart_wallet/withdrawal_scripts/lovelace_spending_limit_logic.{
  within_lovelace_spending_limit,
}

/// Is this credential a verification key (a wallet), not a script?
pub fn is_key_credential(credential: Credential) -> Bool {
  when credential is {
    VerificationKey(_) -> True
    Script(_) -> False
  }
}

/// A payroll payment output: a positive ADA amount, no other assets, and a
/// key-controlled address. A zero-ADA output would be a no-op; a token-bearing
/// output would move value the treasury policy does not govern.
pub fn is_payroll_output(output: Output) -> Bool {
  and {
    is_key_credential(output.address.payment_credential),
    assets.is_zero(assets.without_lovelace(output.value)),
    assets.lovelace_of(output.value) > 0,
  }
}

/// Every output is either the treasury's own continuation or a payroll payment.
pub fn only_payroll_outputs(self: Transaction, wallet: Credential) -> Bool {
  list.all(
    self.outputs,
    fn(output) {
      output.address.payment_credential == wallet || is_payroll_output(output)
    },
  )
}

/// The full Bonko spend rule. `wallet` must be the treasury's script
/// credential and `wallet_token_name` its identifying NFT, exactly as the
/// delegated script is parameterized.
pub fn payroll_spend_rule(
  self: Transaction,
  wallet: Credential,
  wallet_token_name: AssetName,
  max_outflow: Lovelace,
  max_fee: Lovelace,
) -> Bool {
  and {
    params_valid(max_fee),
    max_outflow > 0,
    within_lovelace_spending_limit(self, wallet, wallet_token_name, max_outflow),
    fee_within_cap(self, max_fee),
    only_payroll_outputs(self, wallet),
  }
}

// --------------------------------- TESTS --------------------------------------

const wallet_hash: ScriptHash =
  #"00000000000000000000000000000000000000000000000000000000"

const key_hash: VerificationKeyHash =
  #"11111111111111111111111111111111111111111111111111111111"

const other_script_hash: ScriptHash =
  #"22222222222222222222222222222222222222222222222222222222"

test only_payroll_outputs_accepts_key_ada() {
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: address.from_verification_key(key_hash),
          value: assets.from_lovelace(2_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  only_payroll_outputs(tx, Script(wallet_hash))
}

test only_payroll_outputs_accepts_treasury_continuation() {
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: address.from_script(wallet_hash),
          value: assets.from_lovelace(2_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  only_payroll_outputs(tx, Script(wallet_hash))
}

test only_payroll_outputs_rejects_tokens() fail {
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: address.from_verification_key(key_hash),
          value: assets.from_asset(
            #"33333333333333333333333333333333333333333333333333333333",
            #"746f6b656e",
            1,
          ),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  only_payroll_outputs(tx, Script(wallet_hash))
}

test only_payroll_outputs_rejects_script_recipient() fail {
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: address.from_script(other_script_hash),
          value: assets.from_lovelace(2_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  only_payroll_outputs(tx, Script(wallet_hash))
}

test only_payroll_outputs_rejects_zero_ada() fail {
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: address.from_verification_key(key_hash),
          value: assets.from_lovelace(0),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  only_payroll_outputs(tx, Script(wallet_hash))
}
