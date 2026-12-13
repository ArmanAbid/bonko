/**
 * Entry point: start the Bonko HTTP service.
 *
 * The service is stateless apart from `backend/data/`, and its chain connection
 * comes from the shared root `.env`. It reads the blueprint at startup but only
 * fails a request when that request actually needs it, so `GET /api/state`
 * keeps working before `just build`.
 */

import { loadServerConfig } from "./config.js";
import { createServer } from "./server.js";
import { createDeps } from "./service.js";

const config = loadServerConfig();
const deps = createDeps(config);

// Pending builds are for signing now, not for the archive. A week is generous.
void deps.pending.prune(7 * 24 * 60 * 60 * 1000).catch(() => undefined);

const server = createServer(deps);

server.listen(config.port, config.host, () => {
  const status = deps.chain.status();
  const treasury = status.blueprint.ok ? "blueprint ok" : "blueprint missing";
  const chain = status.env.ok
    ? `${status.network} via ${status.provider}`
    : `env incomplete (${status.env.missing.join("; ")})`;
  console.log(`[bonko] listening on http://${config.host}:${config.port}`);
  console.log(`[bonko] chain: ${chain}`);
  console.log(`[bonko] ${treasury}`);
  if (!status.blueprint.ok) {
    console.log("[bonko] build the contracts first: cd on-chain && aiken build && cp plutus.json ../blueprint/plutus.json");
  }
  console.log(`[bonko] data: ${config.dataDir}`);
});

function shutdown(signal: string): void {
  console.log(`[bonko] ${signal}: closing`);
  server.close(() => process.exit(0));
  // Do not hang forever on a kept-alive connection.
  setTimeout(() => process.exit(0), 5_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
