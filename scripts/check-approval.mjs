/**
 * Drive the approval flow with a fake CIP-30 wallet.
 *
 * Why: the real check needs a browser extension, which a headless test cannot
 * install. This injects a wallet that behaves like one — including `signData`,
 * which is the call that opens a wallet popup for a person — and then proves
 * three things:
 *
 *   1. Approve opens the confirm dialog.
 *   2. Confirming calls `signData` exactly once and records the approval.
 *   3. A second approval from the same wallet key is refused, so one key
 *      cannot fill two seats of a 2-of-N policy.
 *
 * Prerequisites: the preview must be running (`node serve-preview.mjs`) and
 * Playwright + a Chromium build must exist. Override the defaults with
 * PLAYWRIGHT_MODULE / CHROMIUM_BIN / BONKO_URL.
 *
 *   node scripts/check-approval.mjs
 */

import { createRequire } from "node:module";

const BASE = process.env.BONKO_URL ?? "http://127.0.0.1:3000";
const PLAYWRIGHT =
  process.env.PLAYWRIGHT_MODULE ?? "/opt/freecode-tools/node_modules/playwright/index.mjs";
const CHROMIUM = process.env.CHROMIUM_BIN ?? "/usr/lib/chromium/chromium-headless-shell";

const require = createRequire(import.meta.url);

async function loadPlaywright() {
  try {
    return await import(PLAYWRIGHT);
  } catch {
    try {
      return require("playwright");
    } catch {
      console.error(
        `Playwright not found. Install it, or point PLAYWRIGHT_MODULE at a bundle:\n  PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/check-approval.mjs`,
      );
      process.exit(2);
    }
  }
}

const { chromium } = await loadPlaywright();

const browser = await chromium.launch({
  executablePath: CHROMIUM,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });

const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));

/** A CIP-30 wallet whose keys change per signature unless pinned. */
const installWallet = () =>
  page.addInitScript(() => {
    window.__signDataCalls = [];
    const api = {
      getNetworkId: async () => 0,
      getUsedAddresses: async () => ["60" + "11".repeat(28)],
      getUnusedAddresses: async () => [],
      getChangeAddress: async () => "60" + "11".repeat(28),
      getBalance: async () => "1a59682f00",
      signTx: async () => "a10081825820" + "00".repeat(32),
      // One stable key: the same person approving twice.
      signData: async (address, payload) => {
        window.__signDataCalls.push({ address, payload });
        return { signature: "845846a2012767", key: "a4010103" };
      },
    };
    window.cardano = {
      eternl: {
        id: "eternl",
        name: "Eternl",
        icon: "",
        apiVersion: "1",
        enable: async () => api,
      },
    };
  });

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${label}`);
  if (!ok) failures += 1;
};

await installWallet();

// Sign in through the demo hatch, then land straight on the run that starts as
// a draft so the approval buttons are in their real state.
await page.goto(`${BASE}/#/login`);
await page.getByRole("button", { name: "Explore the demo workspace" }).click();
await page.getByText("Good morning").waitFor();

await page.goto(`${BASE}/#/app/runs/r-oct`);
await page.getByText("Approvals").first().waitFor();

const submit = page.getByRole("button", { name: /Submit for checks/ });
if (await submit.count()) {
  await submit.click();
  await page.waitForTimeout(300);
}

// --- 1. the dialog ---------------------------------------------------------
await page.getByRole("button", { name: "Approve", exact: true }).first().click();
const dialog = page.getByRole("dialog", { name: "Confirm approval" });
await dialog.waitFor();
const text = (await dialog.innerText()).replace(/\s+/g, " ");
check(/23,650\.00/.test(text), "confirm dialog shows the run total");
check(/1 of 2/.test(text), "confirm dialog shows the approval count");
check(/Signing as /.test(text), "confirm dialog names the approver");

// --- 2. confirming calls signData -----------------------------------------
await page.getByRole("button", { name: /Connect & confirm|Confirm with wallet/ }).click();
await page.waitForTimeout(1000);

const calls = await page.evaluate(() => window.__signDataCalls ?? []);
check(calls.length === 1, `signData called once (got ${calls.length})`);
if (calls[0]) {
  const hex = calls[0].payload;
  const decoded = Buffer.from(hex, "hex").toString("utf8");
  check(/approve-run/.test(decoded), "signed payload is an approve-run message");
  check(/r-oct/.test(decoded), "signed payload names the run");
}
check(
  (await page.getByRole("dialog", { name: "Confirm approval" }).count()) === 0,
  "dialog closes after the signature",
);
const approvedChips = await page.locator("main").getByText("Approved", { exact: true }).count();
check(approvedChips === 1, `one approval recorded (got ${approvedChips})`);

// --- 3. the same wallet cannot approve twice ------------------------------
await page.getByRole("button", { name: "Approve", exact: true }).first().click();
await page.getByRole("dialog", { name: "Confirm approval" }).waitFor();
await page.getByRole("button", { name: /Confirm with wallet/ }).click();
await page.waitForTimeout(800);

const alert = await page
  .getByRole("alert")
  .innerText()
  .catch(() => "");
check(/already approved/i.test(alert), "second approval with the same key is refused");
check(
  (await page.getByRole("dialog", { name: "Confirm approval" }).count()) === 1,
  "dialog stays open on the refusal",
);
const afterRefusal = await page.locator("main").getByText("Approved", { exact: true }).count();
check(afterRefusal === 1, `still one approval recorded (got ${afterRefusal})`);

check(pageErrors.length === 0, `no page errors${pageErrors.length ? `: ${pageErrors[0]}` : ""}`);

await browser.close();
console.log(failures === 0 ? "\napproval flow: passed" : `\napproval flow: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
