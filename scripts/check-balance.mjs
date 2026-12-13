/**
 * Drive the wallet balance the way a person would: connect a fake CIP-30
 * wallet, then read what the Wallets page shows.
 *
 * Why this exists: "my wallet has ADA but it shows 0" was a real report. The
 * causes were (a) asking the chain about a single address instead of the
 * wallet's own total, and (b) silently swallowing a failed read. This pins
 * both fixes down with a wallet whose answers we control:
 *
 *   1. The wallet's own `getBalance` is used, and 1,500 ADA appears.
 *   2. With `getBalance` broken, every address the wallet reveals is summed.
 *   3. A wallet on the wrong network says so instead of showing 0.
 *
 * Prerequisites: the preview must be running (`node serve-preview.mjs`) and
 * Playwright + a Chromium build must exist. Override with PLAYWRIGHT_MODULE /
 * CHROMIUM_BIN / BONKO_URL.
 *
 *   node scripts/check-balance.mjs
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
        `Playwright not found. Install it, or point PLAYWRIGHT_MODULE at a bundle:\n  PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/check-balance.mjs`,
      );
      process.exit(2);
    }
  }
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ["--no-sandbox"] });

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${label}`);
  if (!ok) failures += 1;
};

/** Two derived addresses. Funds sit on the second one only. */
const ADDRESS_A = "60" + "22".repeat(28);
const ADDRESS_B = "60" + "33".repeat(28);

/** bech32 → hex, so the route can answer by address without the app's encoder. */
function bech32ToHex(address) {
  const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const data = address.slice(address.lastIndexOf("1") + 1, -6);
  const words = [...data].map((char) => CHARSET.indexOf(char));
  const bytes = [];
  let accumulator = 0;
  let bits = 0;
  for (const word of words) {
    accumulator = ((accumulator << 5) | word) >>> 0;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("hex");
}

/**
 * @param {{ networkId?: number, balance?: string | null, used?: string[], chainAmounts?: Record<string, string> }} config
 *   balance: CBOR hex to return, or null to make `getBalance` throw.
 *   chainAmounts: hex address → lovelace, served by an intercepted backend.
 */
async function openWorkspace(config) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));

  await page.addInitScript(
    (settings) => {
      window.__balanceCalls = [];
      const api = {
        getNetworkId: async () => settings.networkId,
        getUsedAddresses: async () => settings.used,
        getUnusedAddresses: async () => [],
        getChangeAddress: async () => settings.change ?? settings.used[0],
        getBalance: async () => {
          window.__balanceCalls.push("getBalance");
          if (settings.balance === null) throw new Error("wallet is locked");
          return settings.balance;
        },
        signTx: async () => "a10081825820" + "00".repeat(32),
        signData: async () => ({ signature: "845846a2012767", key: "a4010103" }),
      };
      window.cardano = {
        eternl: { id: "eternl", name: "Eternl", icon: "", apiVersion: "1", enable: async () => api },
      };
    },
    {
      networkId: config.networkId ?? 0,
      balance: config.balance === undefined ? "1a59682f00" : config.balance,
      used: config.used ?? [ADDRESS_A],
      change: config.change,
    },
  );

  // The chain fallback: answer deterministically in the browser, so no funded
  // Preprod address is needed.
  if (config.chainAmounts) {
    await page.route("**/api/chain/balance?*", async (route) => {
      const url = new URL(route.request().url());
      const address = url.searchParams.get("address") ?? "";
      const lovelace = config.chainAmounts[bech32ToHex(address)] ?? "0";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ address, lovelace, ada: "0", utxoCount: 0, assets: [] }),
      });
    });
  }

  await page.goto(`${BASE}/#/login`);
  await page.getByRole("button", { name: "Explore the demo workspace" }).click();
  await page.getByText("Good morning").waitFor();
  await page.goto(`${BASE}/#/app/wallets`);
  await page.getByRole("heading", { name: "Funding wallet" }).waitFor();
  await page.getByRole("button", { name: /Connect .*Eternl/ }).click();
  await page.waitForTimeout(900);

  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  return { page, context, errors, text };
}

// --- 1. the wallet's own total -------------------------------------------------
{
  const { page, context, errors, text } = await openWorkspace({ networkId: 0 });
  check(/Eternl connected/.test(text), "wallet connects");
  check(/1,500\.00/.test(text), "shows the wallet's own 1,500 ADA");
  check(/Wallet balance on chain/.test(text), "labels it as the on-chain balance");
  const calls = await page.evaluate(() => window.__balanceCalls ?? []);
  check(calls.length >= 1, `asked the wallet for its balance (${calls.length} call)`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await context.close();
}

// --- 2. getBalance broken: sum every address --------------------------------
{
  const { context, errors, text } = await openWorkspace({
    networkId: 0,
    balance: null, // the wallet refuses to report a total
    used: [ADDRESS_A],
    change: ADDRESS_B,
    chainAmounts: {
      [ADDRESS_A]: "0", // empty: reading only this used to show 0
      [ADDRESS_B]: "3000000",
    },
  });
  check(/3\.00/.test(text), "sums the addresses the wallet revealed (3 ADA)");
  check(/Summed across/.test(text), "says the number came from the chain");
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await context.close();
}

// --- 3. wrong network: say so, do not fake a zero ---------------------------
{
  const { page, context, text } = await openWorkspace({ networkId: 1 });
  check(/Wallet balance unavailable/.test(text), "labels the balance as unavailable");
  check(/wallet is on Mainnet, but Bonko is on Preprod/i.test(text), "names both networks");
  check(/1,500\.00/.test(text) === false, "does not show the wallet's ADA");

  // The rest of the app used to fall back to the sample 152,430 or a bare 0.
  await page.goto(`${BASE}/#/app`);
  await page.getByText("Good morning").waitFor();
  const home = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  check(/Wallet balance could not be read/.test(home), "home explains the failed read");
  check(/Funding wallet —/.test(home), "home shows a dash, not a number");
  check(/balance unavailable/.test(home), "the run card says the balance is unavailable");
  check(
    (await page.getByTitle(/addr_test1/).count()) > 0,
    "the header chip shows the address instead of 0 ADA",
  );
  await context.close();
}

await browser.close();
console.log(failures === 0 ? "\nwallet balance: passed" : `\nwallet balance: ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
