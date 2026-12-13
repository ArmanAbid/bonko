/**
 * Runnable status check for the off-chain component.
 *
 *   npm start                 # blueprint + environment readiness
 *   npm start validate <addr> # decode an address against the configured network
 *
 * The HTTP backend is the main consumer of this library; this CLI exists so a
 * developer can confirm the blueprint and chain connection without starting it.
 */

import { keyHashOfAddress, loadBlueprint, loadEnv } from "./node.js";
import { checkAddress, explorerTxUrl, networkIdOf } from "./validate.js";

function printStatus(): void {
  const blueprint = loadBlueprint();
  if (blueprint.ok) {
    console.log(`Blueprint: ${blueprint.path}`);
    for (const [role, code] of Object.entries(blueprint.validators)) {
      console.log(`  ${role.padEnd(24)} ${code.length} hex chars`);
    }
  } else {
    console.log(`Blueprint: ${blueprint.error}`);
    console.log("Searched:");
    for (const path of blueprint.searched) console.log(`  ${path}`);
  }

  console.log("");
  const env = loadEnv();
  if (!env.ok) {
    console.log("Environment is not ready:");
    for (const item of env.missing) console.log(`  - ${item}`);
    return;
  }
  console.log(`Network:  ${env.env.network} (id ${env.env.networkId})`);
  console.log(`Provider: ${env.env.provider.kind}`);
  console.log(`Explorer: ${explorerTxUrl(env.env.network, "<tx-hash>")}`);
}

function printAddress(address: string): void {
  const env = loadEnv();
  const networkId = env.ok ? env.env.networkId : networkIdOf("preview");
  const check = checkAddress(address, networkId);
  console.log(JSON.stringify(check, null, 2));
  if (check.ok) console.log(`Payment key hash: ${keyHashOfAddress(check.address)}`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "validate" && args[0]) {
  printAddress(args[0]);
} else {
  printStatus();
}
