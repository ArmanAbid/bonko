/**
 * The HTTP surface.
 *
 * Plain `node:http`, no framework: the route table is small and explicit, and
 * the service layer holds all the behaviour. Every response is JSON except the
 * CORS preflight. Errors are `{ error, details? }` with a status that tells the
 * UI whether to retry (503), fix the request (400/409), or report a bug (500).
 */

import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";

import { asHttpError, badRequest, HttpError, notFound } from "./errors.js";
import { RateLimiter } from "./ratelimit.js";
import { BonkoService, type AppDeps } from "./service.js";

type Route = {
  method: string;
  pattern: RegExp;
  handler: (context: {
    req: IncomingMessage;
    url: URL;
    body: unknown;
    params: string[];
  }) => Promise<unknown> | unknown;
};

const READ_METHODS = new Set(["POST", "PUT", "PATCH"]);

function routes(service: BonkoService): Route[] {
  return [
    {
      method: "GET",
      pattern: /^\/api\/health$/,
      handler: () => service.health(),
    },
    {
      method: "GET",
      pattern: /^\/api\/config$/,
      handler: () => service.configView(),
    },
    {
      method: "POST",
      pattern: /^\/api\/config\/reload$/,
      handler: () => {
        service.chain.reload();
        return service.configView();
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/state$/,
      handler: () => service.readState(),
    },
    {
      method: "PUT",
      pattern: /^\/api\/state$/,
      handler: ({ body }) => service.replaceState(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/state\/reset$/,
      handler: () => service.resetState(),
    },
    {
      method: "GET",
      pattern: /^\/api\/chain\/balance$/,
      handler: async ({ url }) => {
        const address = url.searchParams.get("address");
        if (!address) throw badRequest('"address" is required');
        return service.chain.balance(address);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/chain\/tx$/,
      handler: async ({ url }) => {
        const hash = url.searchParams.get("hash");
        if (!hash) throw badRequest('"hash" is required');
        return service.chain.txStatus(hash);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/chain\/utxos$/,
      handler: async ({ url }) => {
        const address = url.searchParams.get("address");
        if (!address) throw badRequest('"address" is required');
        const utxos = await service.chain.utxosAt(address);
        return { address, utxos: service.chain.summarizeUtxos(utxos) };
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/chain\/tip$/,
      handler: () => service.chain.tip(),
    },
    {
      method: "POST",
      pattern: /^\/api\/devnet\/topup$/,
      handler: async ({ body }) => {
        if (service.chain.providerKind !== "yaci") {
          throw badRequest("The faucet is only available when INDEXER_URL points at a local Yaci devnet");
        }
        const value = (body ?? {}) as Record<string, unknown>;
        const address = typeof value.address === "string" ? value.address : "";
        const ada = typeof value.ada === "string" || typeof value.ada === "number"
          ? String(value.ada)
          : "1000";
        if (!address) throw badRequest('"address" is required');
        if (!(Number(ada) > 0)) throw badRequest('"ada" must be greater than zero');
        const toppedUp = await service.chain.topup(address, ada);
        if (!toppedUp) throw badRequest("The configured provider is not a Yaci devnet");
        return { ok: true, address, ada };
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/validate\/addresses$/,
      handler: ({ body }) => service.validateAddresses(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/validate\/run$/,
      handler: ({ body }) => service.validateRun(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/tx\/direct\/build$/,
      handler: ({ body }) => service.buildDirect(body),
    },
    {
      method: "GET",
      pattern: /^\/api\/tx\/([0-9a-fA-F]{8,64})$/,
      handler: ({ params }) => service.pendingTx(params[0]!),
    },
    {
      method: "POST",
      pattern: /^\/api\/tx\/([0-9a-fA-F]{8,64})\/submit$/,
      handler: ({ params, body }) => service.submit(params[0]!, body),
    },
    {
      method: "GET",
      pattern: /^\/api\/treasury$/,
      handler: () => service.treasuryStatus(),
    },
    {
      method: "POST",
      pattern: /^\/api\/treasury\/deploy$/,
      handler: ({ body }) => service.deployTreasury(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/treasury\/fund$/,
      handler: ({ body }) => service.fundTreasury(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/treasury\/spend$/,
      handler: ({ body }) => service.spendTreasury(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/treasury\/discard$/,
      handler: () => service.discardTreasury(),
    },
    {
      method: "POST",
      pattern: /^\/api\/treasury\/close$/,
      handler: ({ body }) => service.closeTreasury(body),
    },
    {
      method: "POST",
      pattern: /^\/api\/runs\/([^/]+)\/settle$/,
      handler: ({ params, body }) => service.settleRun(decodeURIComponent(params[0]!), body),
    },
    {
      method: "POST",
      pattern: /^\/api\/payments\/solo$/,
      handler: ({ body }) => service.recordSolo(body),
    },
  ];
}

export function createServer(deps: AppDeps): Server {
  const service = new BonkoService(deps);
  const table = routes(service);
  const limiter = new RateLimiter(deps.config.rateLimitPerMinute);

  return createHttpServer((req, res) => {
    void handle(req, res, table, deps, service, limiter);
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  table: Route[],
  deps: AppDeps,
  service: BonkoService,
  limiter: RateLimiter,
) {
  setCors(res, deps.config.corsOrigin);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    // Count first: unauthenticated floods should be cheap to refuse.
    const budget = limiter.check(clientOf(req));
    if (!budget.allowed) {
      res.setHeader("Retry-After", String(budget.retryAfter));
      throw new HttpError(429, "Too many requests. Try again in a moment.");
    }
    res.setHeader("X-RateLimit-Remaining", String(budget.remaining));

    authorize(req, deps.config.apiToken);

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const path = url.pathname;
    const method = (req.method ?? "GET").toUpperCase();

    let pathMatched = false;
    for (const route of table) {
      const match = route.pattern.exec(path);
      if (!match) continue;
      pathMatched = true;
      if (route.method !== method) continue;

      const body = READ_METHODS.has(method)
        ? await readJson(req, deps.config.bodyLimitBytes)
        : undefined;
      const result = await route.handler({
        req,
        url,
        body,
        params: match.slice(1),
      });
      if (result === undefined) {
        res.writeHead(204);
        res.end();
        return;
      }
      sendJson(res, 200, result);
      return;
    }

    if (pathMatched) throw new HttpError(405, `Method ${method} is not allowed on ${path}`);
    throw notFound(`No route for ${method} ${path}`);
  } catch (error) {
    const failure = asHttpError(error);
    if (failure.status >= 500) {
      // Log the stack for the operator, but never echo it to the client.
      console.error(`[bonko] ${req.method} ${req.url}:`, error);
    }
    sendJson(res, failure.status, {
      error: failure.message,
      ...(failure.details !== undefined ? { details: failure.details } : {}),
    });
  }
}

function setCors(res: ServerResponse, origin: string): void {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

/** The caller's address, without trusting proxy headers. */
function clientOf(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? "unknown";
}

function authorize(req: IncomingMessage, token: string | undefined): void {
  if (!token) return;
  const header = req.headers.authorization ?? "";
  const expected = `Bearer ${token}`;
  const provided = Buffer.from(header);
  const wanted = Buffer.from(expected);
  const ok =
    provided.length === wanted.length && timingSafeEqual(provided, wanted);
  if (!ok) throw new HttpError(401, "A valid bearer token is required");
}

function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, `Request body exceeds ${limit} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(badRequest("Request body must be valid JSON"));
      }
    });
    req.on("error", (error) => reject(error));
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  let payload: string;
  try {
    payload = JSON.stringify(body);
  } catch (error) {
    console.error("[bonko] Could not serialize a response:", error);
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "The server could not serialize its response" }));
    return;
  }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

export { serviceFromDeps };

/** Small helper for tests: build a service without starting a listener. */
function serviceFromDeps(deps: AppDeps): BonkoService {
  return new BonkoService(deps);
}
