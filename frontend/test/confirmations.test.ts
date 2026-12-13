import { confirmationLabel } from "../src/app/confirmations";
import type { TxStatus } from "../src/lib/api";
import assert from "node:assert/strict";

const status = (over: Partial<TxStatus>): TxStatus => ({
  hash: "ab".repeat(32),
  found: true,
  blockHeight: 100,
  blockHash: "aa",
  confirmations: 1,
  confirmed: true,
  tipHeight: 100,
  ...over,
});

// The four honest states, in the words a person reads on the receipt.
assert.equal(
  confirmationLabel({ kind: "ok", status: status({ found: false, blockHeight: null, confirmations: 0 }) }),
  "Pending · not in a block yet",
);
assert.equal(confirmationLabel({ kind: "ok", status: status({ confirmations: 1 }) }), "Confirmed · 1 block");
assert.equal(confirmationLabel({ kind: "ok", status: status({ confirmations: 14 }) }), "Confirmed · 14 blocks");
assert.equal(confirmationLabel({ kind: "error", message: "provider down" }), "Confirmations unknown");
assert.equal(confirmationLabel({ kind: "loading" }), "Checking confirmations…");
assert.equal(confirmationLabel({ kind: "idle" }), "Checking confirmations…");

console.log("confirmation labels: all assertions passed");
