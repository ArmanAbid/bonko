import { lovelaceFromValue } from "../src/lib/wallet";
import assert from "node:assert/strict";

// CIP-30 `getBalance()` returns a CBOR Value, not a number. These are the two
// shapes wallets actually send.

// Lovelace only: 1a 5968 2f00 → uint32 1_500_000_000.
assert.equal(lovelaceFromValue("1a59682f00"), 1_500_000_000n);

// Small values use the short form: 00 → 0, 1a is not needed below 24.
assert.equal(lovelaceFromValue("00"), 0n);
assert.equal(lovelaceFromValue("17"), 23n);
assert.equal(lovelaceFromValue("1818"), 24n);

// With native assets: [coin, {policy: {name: qty}}] → 82 1a 5968 2f00 a1 ...
assert.equal(lovelaceFromValue("821a59682f00a100a140a0"), 1_500_000_000n);
// 2_000_000 ADA, the kind of number a treasury holds: 1b 0000 01d1 a94a 2000.
assert.equal(lovelaceFromValue("821b000001d1a94a2000a0"), 2_000_000_000_000n);

// Wallets that report "0" or an empty string are not an error.
assert.equal(lovelaceFromValue("0"), 0n);
assert.equal(lovelaceFromValue(""), 0n);

// A byte string is not a Value: refusing beats showing a wrong number.
assert.throws(() => lovelaceFromValue("58601a59682f00"), /could not read/);
assert.throws(() => lovelaceFromValue("zz"), /could not read/);

console.log("wallet balance decode: all assertions passed");
