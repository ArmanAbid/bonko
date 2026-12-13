import { buildDrafts, defaultMapping, looksLikeHeader, parseAmount, parseCsv, suggestRole } from "../src/lib/csv";
import assert from "node:assert/strict";

// quoted commas + CRLF + BOM
const a = parseCsv('\uFEFFname,wallet,amount\r\n"Rivera, Ana",addr1abc,"1,200.50"\r\n');
assert.deepEqual(a.rows, [["name","wallet","amount"],["Rivera, Ana","addr1abc","1,200.50"]]);
assert.equal(a.delimiter, ",");

// semicolons with decimal commas
const b = parseCsv("name;wallet;amount\nAna;addr1x;1200,50\n");
assert.equal(b.delimiter, ";");
assert.equal(parseAmount("1200,50"), 1200.5);
assert.equal(parseAmount("1 200,50 ADA"), 1200.5);
assert.equal(parseAmount("$1,200.50"), 1200.5);
assert.equal(parseAmount("1,200"), 1200);
assert.equal(parseAmount("12.5.5"), null);
assert.equal(parseAmount("abc"), null);

// tabs
assert.equal(parseCsv("name\twallet\tamount\nA\taddr1x\t10\n").delimiter, "\t");

// header detection and role guessing
assert.equal(looksLikeHeader(["Name","Wallet address","Amount (ADA)"]), true);
assert.equal(looksLikeHeader(["Ana Rivera","addr_test1vqxyz","3200"]), false);
assert.equal(suggestRole("Wallet address"), "wallet");
assert.equal(suggestRole("Person"), "name");
assert.equal(suggestRole("Salary"), "amount");
assert.equal(suggestRole("Pay basis"), "basis");
assert.equal(suggestRole("Reference"), "reference");
assert.deepEqual(defaultMapping(["Name","Wallet address","Amount (ADA)"], 3), ["name","wallet","amount"]);
assert.deepEqual(defaultMapping(["Name","Wallet","Amount"], 3), ["name","wallet","amount"]);

// duplicate + local problems in one pass
const rows = [
  ["Ana", "addr1a", "10"],
  ["Ana again", "ADDR1A", "20"],
  ["Zero", "addr1z", "0"],
  ["Bad amount", "addr1b", "ten"],
  ["No wallet", "", "5"],
];
const drafts = buildDrafts(rows, ["name","wallet","amount"], 2);
assert.equal(drafts[0]!.problem, undefined);
assert.match(drafts[1]!.problem!, /Same address as row 2/);
assert.equal(drafts[2]!.problem, "Amount is zero");
assert.match(drafts[3]!.problem!, /isn't an amount/);
assert.equal(drafts[4]!.problem, "Missing wallet address");
console.log("csv parser: all assertions passed");
