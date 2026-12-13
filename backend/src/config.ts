/**
 * Server configuration. The chain connection is *not* here: it comes from the
 * shared root `.env` through `bonko-off-chain/node`, so this service reacts to
 * the same keys as every other component (see AGENTS.md, golden rule 3).
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
/** `backend/` whether this runs from `src/` (tsx) or `dist/` (compiled). */
const backendRoot = resolve(here, "..");

export type ServerConfig = {
  host: string;
  port: number;
  /** Directory for the persisted workspace, deployment and pending builds. */
  dataDir: string;
  statePath: string;
  deploymentPath: string;
  pendingDir: string;
  /** `*` by default so the Vite dev server can call it from another origin. */
  corsOrigin: string;
  /** When set, every `/api` call needs `Authorization: Bearer <token>`. */
  apiToken?: string;
  /** Requests allowed per client per minute. */
  rateLimitPerMinute: number;
  bodyLimitBytes: number;
};

function integer(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadServerConfig(): ServerConfig {
  const dataDir = resolve(
    process.env.BONKO_DATA_DIR?.trim() || resolve(backendRoot, "data"),
  );
  return {
    host: process.env.BONKO_HOST?.trim() || "127.0.0.1",
    port: integer(process.env.BONKO_PORT ?? process.env.PORT, 8787),
    dataDir,
    statePath: resolve(dataDir, "state.json"),
    deploymentPath: resolve(dataDir, "treasury.json"),
    pendingDir: resolve(dataDir, "pending"),
    corsOrigin: process.env.BONKO_CORS_ORIGIN?.trim() || "*",
    apiToken: process.env.BONKO_API_TOKEN?.trim() || undefined,
    rateLimitPerMinute: integer(process.env.BONKO_RATE_LIMIT, 600),
    bodyLimitBytes: integer(process.env.BONKO_BODY_LIMIT, 2 * 1024 * 1024),
  };
}
