//// FORKED from input-output-hk/contracts-library v0.2.0 (Apache-2.0).
//// Bonko keeps the reference validator in-tree so it owns the deployed
//// script hashes; behaviour is unchanged. See ../../../README upstream.
//// Bonko's settings validator: the reference spend/mint handlers with the
//// **typed** datum predicate. The upstream reference passes `fn(_) { True }`,
//// which accepts any `Data` as the next settings value; the typed predicate
//// requires the shape consumers can cast (`Constr(0, [_])`), so a proposal
//// cannot commit a value the treasury then chokes on.
////
//// The timelock is still the only brake on an admin: `propose_auth` and
//// `apply_auth` are the deploying key, so one key can propose a new signer
//// threshold and apply it after `apply_delay`. Bonko therefore enforces a
//// meaningful delay (see backend/src/service.ts) and documents the admin's
//// authority instead of pretending it is multisig.
//// See `docs/settings/spec.md` §3.d and §6.a.

use cardano/address.{Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference, Transaction}
use contracts_library/settings/reference
use contracts_library/settings/typed.{validate_datum}
use contracts_library/settings/types.{
  MintRedeemer, SettingsDatum, SpendRedeemer,
}

/// Settings validator with the typed datum shape check. Every proposed value
/// must be `Constr(0, [_])`, matching the wallet config the treasury reads.
validator settings(
  seed_utxo: OutputReference,
  propose_auth: Credential,
  apply_auth: Credential,
  apply_delay: Int,
  settings_token_name: AssetName,
) {
  spend(
    datum: Option<SettingsDatum>,
    redeemer: SpendRedeemer,
    own_ref: OutputReference,
    self: Transaction,
  ) {
    reference.reference_spend(
      propose_auth,
      apply_auth,
      apply_delay,
      datum,
      redeemer,
      own_ref,
      self,
      validate_datum,
    )
  }

  mint(redeemer: MintRedeemer, own_policy: PolicyId, self: Transaction) {
    reference.reference_mint(
      seed_utxo,
      apply_auth,
      settings_token_name,
      redeemer,
      own_policy,
      self,
      validate_datum,
    )
  }

  else(_) {
    fail
  }
}
