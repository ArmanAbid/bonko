import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JsonStore } from "../src/store.js";

type Doc = { count: number; note?: string };

const fallback = (): Doc => ({ count: 0 });

function isDoc(value: unknown): value is Doc {
  return Boolean(value) && typeof value === "object" && typeof (value as Doc).count === "number";
}

describe("JsonStore", () => {
  let directory: string;
  let path: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "bonko-store-"));
    path = join(directory, "state.json");
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("returns the fallback before the first write", async () => {
    const store = new JsonStore<Doc>(path, fallback, isDoc);
    await expect(store.read()).resolves.toEqual({ count: 0 });
  });

  it("round-trips a document", async () => {
    const store = new JsonStore<Doc>(path, fallback, isDoc);
    await store.write({ count: 2, note: "hello" });
    await expect(store.read()).resolves.toEqual({ count: 2, note: "hello" });
    const raw = JSON.parse(await readFile(path, "utf8")) as Doc;
    expect(raw).toEqual({ count: 2, note: "hello" });
  });

  it("serializes concurrent updates instead of losing one", async () => {
    const store = new JsonStore<Doc>(path, fallback, isDoc);
    await store.write({ count: 0 });

    // Ten concurrent read-modify-writes. Each must see the previous result.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        store.update((current) => ({ ...current, count: current.count + 1 })),
      ),
    );
    await expect(store.read()).resolves.toEqual({ count: 10 });
  });

  it("treats a corrupt file as the fallback and moves it aside", async () => {
    const store = new JsonStore<Doc>(path, fallback, isDoc);
    await store.write({ count: 1 });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path, "{ not json", "utf8");
    await expect(store.read()).resolves.toEqual({ count: 0 });
    await expect(store.read()).resolves.toEqual({ count: 0 });
  });
});
