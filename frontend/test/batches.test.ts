import { chunk, transactionCount, MAX_OUTPUTS } from "../src/lib/batches";
import assert from "node:assert/strict";

// A small run stays a single transaction.
assert.equal(transactionCount(0), 0);
assert.equal(transactionCount(1), 1);
assert.equal(transactionCount(MAX_OUTPUTS), 1);
// The split is by output count, so 11 needs two and 21 needs three.
assert.equal(transactionCount(MAX_OUTPUTS + 1), 2);
assert.equal(transactionCount(21), 3);
assert.equal(transactionCount(26), 3);

const groups = chunk(Array.from({ length: 26 }, (_, i) => i));
assert.equal(groups.length, 3);
assert.deepEqual(groups.map((group) => group.length), [10, 10, 6]);
// No output is dropped or duplicated by the split.
assert.deepEqual(groups.flat(), Array.from({ length: 26 }, (_, i) => i));
assert.deepEqual(chunk([]), []);

console.log("batch planner: all assertions passed");
