import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ServerConfig } from "../src/config.js";
import { BonkoService, createDeps } from "../src/service.js";
import { emptyState } from "../src/types.js";

describe("workspace state", () => {
  let directory: string;
  let service: BonkoService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "bonko-service-"));
    const config: ServerConfig = {
      host: "127.0.0.1",
      port: 0,
      dataDir: directory,
      statePath: join(directory, "state.json"),
      deploymentPath: join(directory, "treasury.json"),
      pendingDir: join(directory, "pending"),
      corsOrigin: "*",
      bodyLimitBytes: 2 * 1024 * 1024,
    };
    service = new BonkoService(createDeps(config));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("stores the workspace but never a browser's session", async () => {
    const state = {
      ...emptyState("2026-12-12T09:00:00.000Z"),
      session: { email: "lena@northwind.studio", name: "Lena Vogt", at: "2026-12-12T09:00:00.000Z" },
      workspace: { name: "Northwind Studio", setupComplete: true, createdAt: "2026-02-12" },
    };

    const saved = await service.replaceState(state);
    expect(saved.session).toBeNull();

    // Reading it back must not hand the next visitor a login.
    const stored = await service.readState();
    expect(stored.session).toBeNull();
    expect(stored.workspace.name).toBe("Northwind Studio");
  });

  it("hides a session already on disk from older builds", async () => {
    // Write straight to the file store, as an older build would have done.
    await service.deps.state.write({
      ...emptyState("2026-12-12T09:00:00.000Z"),
      session: { email: "lena@northwind.studio", name: "Lena Vogt", at: "2026-12-12T09:00:00.000Z" },
      workspace: { name: "Northwind Studio", setupComplete: true, createdAt: "2026-02-12" },
    });

    const state = await service.readState();
    expect(state.session).toBeNull();
    expect(state.workspace.setupComplete).toBe(true);
  });
});
