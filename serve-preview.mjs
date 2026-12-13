/**
 * Preview host for the Bonko hackathon build.
 *
 * One origin, two jobs:
 *   /api/*  → the Node service (transaction building, address checks, state)
 *   /*      → the built React app, with an SPA fallback
 *
 * Serving both from the same origin is not just convenience: the frontend calls
 * `/api` relatively, so no CORS proxy or hard-coded localhost port is needed and
 * the preview link works in a browser that cannot reach 127.0.0.1:8787.
 *
 * Not a production server. It is a demo shell: no auth, no caching, no TLS.
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createProbe, connect as netConnect } from "node:net";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(fileURLToPath(import.meta.url), "..");
const dist = join(here, "frontend", "dist");
const backendDir = join(here, "backend");

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const WANTED_API_PORT = Number(process.env.BONKO_API_PORT ?? 8787);

// The API is only meant to be reached through this server. A token minted here
// (and injected on the way through) means the port sitting on 127.0.0.1 cannot
// be driven by anything else on the machine, and stale clients get a clear 401.
const API_TOKEN = process.env.BONKO_API_TOKEN?.trim() || randomBytes(24).toString("hex");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
};

// -------------------------------------------------------------- preflight
// A fresh copy of this repo has no installs and no built packages. Say so
// plainly, with the commands, instead of failing a few layers down inside a
// dependency the reviewer has never heard of.
const prerequisites = [
  {
    path: join(here, "off-chain", "dist", "index.js"),
    what: "the off-chain package is not built",
    fix: "cd off-chain && npm ci && npm run build",
  },
  {
    path: join(backendDir, "node_modules", ".bin", "tsx"),
    what: "backend dependencies are not installed",
    fix: "cd backend && npm ci",
  },
  {
    path: join(dist, "index.html"),
    what: "the frontend is not built",
    fix: "cd frontend && npm ci && VITE_BONKO_API=/ npm run build",
  },
];

const missing = prerequisites.filter((item) => !existsSync(item.path));
if (missing.length > 0) {
  console.error("\nBonko cannot start yet:\n");
  for (const item of missing) console.error(`  - ${item.what}\n      fix: ${item.fix}`);
  console.error("\nRun those from the product/ folder, then start this again.\n");
  process.exit(1);
}

// ------------------------------------------------------------- api port
// A previous run (or a crashed one) can leave the API port held. Failing with
// EADDRINUSE buries the reason, so probe first and step to the next free port.

function portIsFree(port) {
  return new Promise((done) => {
    const probe = createProbe();
    probe.once("error", () => done(false));
    probe.once("listening", () => probe.close(() => done(true)));
    probe.listen(port, "127.0.0.1");
  });
}

async function freePort(start) {
  for (let port = start; port < start + 20; port += 1) {
    if (await portIsFree(port)) return port;
  }
  return null;
}

/** Resolve once the API accepts connections, or reject on timeout. */
function waitForPort(port, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((done, fail) => {
    const attempt = () => {
      const socket = netConnect({ port, host: "127.0.0.1" });
      socket.once("connect", () => {
        socket.destroy();
        done();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() > deadline) fail(new Error(`the API did not start on port ${port}`));
        else setTimeout(attempt, 150);
      });
    };
    attempt();
  });
}

const API_PORT = await freePort(WANTED_API_PORT);
if (API_PORT === null) {
  console.error(
    `\nPorts ${WANTED_API_PORT}–${WANTED_API_PORT + 19} are all in use. Free one, or set BONKO_API_PORT.\n`,
  );
  process.exit(1);
}
if (API_PORT !== WANTED_API_PORT) {
  console.warn(
    `\n[api] port ${WANTED_API_PORT} is already in use — a previous run is probably still alive.` +
      `\n[api] using ${API_PORT} instead. To stop the old one:\n` +
      `        lsof -ti:${WANTED_API_PORT} | xargs kill\n`,
  );
}

// ---------------------------------------------------------------- backend

const backend = spawn(
  join(backendDir, "node_modules", ".bin", "tsx"),
  ["src/index.ts"],
  {
    cwd: backendDir,
    env: {
      ...process.env,
      BONKO_PORT: String(API_PORT),
      BONKO_HOST: "127.0.0.1",
      BONKO_API_TOKEN: API_TOKEN,
      BONKO_DATA_DIR: process.env.BONKO_DATA_DIR ?? join(backendDir, "data"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

backend.stdout.on("data", (chunk) => process.stdout.write(`[api] ${chunk}`));
backend.stderr.on("data", (chunk) => process.stderr.write(`[api] ${chunk}`));
let backendExited = false;
backend.on("exit", (code, signal) => {
  backendExited = true;
  if (code !== 0 && code !== null) {
    console.error(
      `\n[api] exited with ${code}${signal ? ` (${signal})` : ""}. The preview cannot serve /api without it.` +
        `\n      Try starting the backend alone to see the full error:  cd backend && npx tsx src/index.ts\n`,
    );
  }
});

const stop = () => {
  backend.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

// ------------------------------------------------------------------ proxy

function proxy(req, res) {
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: API_PORT,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${API_PORT}`,
        // Overwrite, never append: the browser's own header is not trusted.
        authorization: `Bearer ${API_TOKEN}`,
      },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstream.on("error", (error) => {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: `Backend unavailable: ${error.message}` }));
  });
  req.pipe(upstream);
}

// ----------------------------------------------------------------- static

async function sendFile(res, path) {
  const info = await stat(path).catch(() => null);
  if (!info || !info.isFile()) return false;
  res.writeHead(200, {
    "content-type": TYPES[extname(path)] ?? "application/octet-stream",
    "content-length": info.size,
    // The preview is rebuilt on every edit; never let a browser pin old code.
    "cache-control": "no-store",
  });
  createReadStream(path).pipe(res);
  return true;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
    proxy(req, res);
    return;
  }

  // Keep the request inside dist.
  const relative = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  const candidate = join(dist, relative === "/" ? "index.html" : relative);
  if (!candidate.startsWith(dist)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  if (await sendFile(res, candidate)) return;
  // SPA fallback — the app routes on the hash anyway.
  if (await sendFile(res, join(dist, "index.html"))) return;
  res.writeHead(404, { "content-type": "text/plain" }).end("Build the frontend first: cd frontend && npm run build");
});

try {
  await waitForPort(API_PORT);
} catch (failure) {
  console.error(
    `\n[api] did not come up: ${failure.message}` +
      (backendExited ? " The backend process has exited; see the [api] lines above." : "") +
      "\n",
  );
  backend.kill("SIGTERM");
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`[preview] http://${HOST}:${PORT} → app, /api → 127.0.0.1:${API_PORT}`);
});
