/**
 * Preview launcher.
 *
 * The cloud preview proxy forwards to 127.0.0.1:$PORT (3000) while keeping its
 * own listening socket on that port, so the dev server cannot bind there
 * directly. This launcher starts Vite on an internal port and forwards
 * 0.0.0.0:$PORT to it, including websocket upgrades for HMR.
 *
 * Usage: node scripts/dev-preview.mjs
 */
import { spawn } from "node:child_process";
import net from "node:net";

const PUBLIC_PORT = Number(process.env.PORT || 3000);
const DEV_PORT = Number(process.env.BONKO_DEV_PORT || 4100);
const HOST = "127.0.0.1";

const child = spawn(
  "npm",
  ["run", "dev", "--", "--port", String(DEV_PORT), "--host", HOST, "--strictPort"],
  { stdio: "inherit" },
);

let shuttingDown = false;

const server = net.createServer((client) => {
  const upstream = net.connect({ port: DEV_PORT, host: HOST });
  const close = () => {
    client.destroy();
    upstream.destroy();
  };
  client.on("error", close);
  upstream.on("error", close);
  client.on("close", close);
  upstream.on("close", close);
  client.pipe(upstream);
  upstream.pipe(client);
});

server.on("error", (error) => {
  console.error("[preview] forwarder error:", error.message);
  stop();
});

function stop() {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close();
  child.kill("SIGTERM");
  setTimeout(() => process.exit(0), 400);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

child.on("exit", (code) => {
  if (shuttingDown) return;
  console.error(`[preview] dev server exited with ${code}`);
  server.close();
  process.exit(code ?? 1);
});

/** Wait for the dev server to accept connections, then take over the public port. */
function ready(attempt = 0) {
  if (shuttingDown) return;

  const probe = net.connect({ port: DEV_PORT, host: HOST });
  const retry = () => {
    probe.destroy();
    if (attempt > 80) {
      console.error("[preview] dev server did not start in time");
      stop();
      return;
    }
    setTimeout(() => ready(attempt + 1), 150);
  };

  probe.on("connect", () => {
    probe.destroy();
    server.listen(PUBLIC_PORT, "0.0.0.0", () => {
      console.log(`[preview] http://0.0.0.0:${PUBLIC_PORT} -> ${HOST}:${DEV_PORT}`);
    });
  });
  probe.on("error", retry);
}

ready();
