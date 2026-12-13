#!/usr/bin/env node
/**
 * Smoke-check a running Bonko demo.
 *
 *   node scripts/smoke-api.mjs                # against http://127.0.0.1:3000
 *   node scripts/smoke-api.mjs http://host:3000
 *
 * Plain Node, no dependencies. It only reads and validates; it never writes
 * state, so it is safe to run against a demo someone is looking at.
 */

const base = (process.argv[2] ?? process.env.BONKO_BASE ?? "http://127.0.0.1:3000").replace(/\/+$/, "");

// Checksum-valid Preprod enterprise addresses used by the sample workspace.
const GOOD = [
  "addr_test1vqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqkk6wm6",
  "addr_test1vqpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqsw74k48",
];
const BAD = "not-an-address";

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 200) };
  }
  return { status: response.status, body, headers: response.headers };
}

async function main() {
  console.log(`Bonko smoke check → ${base}\n`);

  // 1. Service is up and knows which network it is on.
  const health = await json("/api/health");
  check("health answers 200", health.status === 200, `got ${health.status}`);
  check("health reports a network", typeof health.body?.network === "string", JSON.stringify(health.body?.network));
  check("blueprint is loaded", health.body?.blueprint?.ok === true, JSON.stringify(health.body?.blueprint));

  // 2. The workspace is readable and carries no session.
  const state = await json("/api/state");
  check("state answers 200", state.status === 200, `got ${state.status}`);
  // A workspace may legitimately be empty — nothing is seeded. What must hold is
  // the shape: both collections exist and every entry has an identifier.
  const people = Array.isArray(state.body?.people) ? state.body.people : null;
  const runs = Array.isArray(state.body?.runs) ? state.body.runs : null;
  check("state has the people and runs collections", people !== null && runs !== null);
  check(
    "state entries are well formed",
    people !== null &&
      runs !== null &&
      people.every((p) => typeof p?.id === "string" && typeof p?.name === "string") &&
      runs.every((r) => typeof r?.id === "string" && Array.isArray(r?.lines)),
  );
  check("shared state carries no session", state.body?.session === null, JSON.stringify(state.body?.session));

  // 3. Address validation accepts real addresses and refuses junk.
  const addresses = await json("/api/validate/addresses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses: [...GOOD, BAD] }),
  });
  check("address check answers 200", addresses.status === 200, `got ${addresses.status}`);
  const results = Array.isArray(addresses.body) ? addresses.body : [];
  check("both good addresses pass", results.slice(0, 2).every((r) => r.ok === true && r.kind === "key"));
  check("junk address is rejected with a reason", results[2]?.ok === false && Boolean(results[2]?.reason));

  // 4. A run with a bad recipient fails validation instead of being payable.
  const run = await json("/api/validate/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      recipients: [
        { name: "Ana", address: GOOD[0], ada: "12.5" },
        { name: "Broken", address: BAD, ada: "4" },
      ],
    }),
  });
  check("run validation answers 200", run.status === 200, `got ${run.status}`);
  check("run with a bad recipient is not ok", run.body?.ok === false, JSON.stringify(run.body?.ok));
  check("run validation names the failing field", (run.body?.errors ?? []).length > 0);

  // 5. The backend is not reachable around the preview host.
  const direct = await fetch(`${base.replace(/:\d+$/, ":8787")}/api/health`).catch(() => null);
  if (direct) {
    check("backend refuses calls without the token", direct.status === 401, `got ${direct.status}`);
  } else {
    console.log("  --  backend port not reachable directly (fine)");
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`\nSmoke check could not run: ${error.message}`);
  console.error("Start the demo first:  node serve-preview.mjs");
  process.exit(1);
});
