/**
 * A tiny JSON document store with atomic, serialized writes.
 *
 * Reads and writes may race with requests, but a write is never visible half
 * done: the document is written to a temporary file in the same directory and
 * renamed over the target. Updates are serialized through one promise chain, so
 * two concurrent `PUT /api/state` calls cannot lose each other's changes.
 */

import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export class JsonStore<T> {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly path: string,
    private readonly fallback: () => T,
    private readonly validate: (value: unknown) => value is T,
  ) {}

  /** Read the document, or the fallback when it does not exist / is unreadable. */
  async read(): Promise<T> {
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return this.fallback();
      throw error;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // A corrupt file should not take the service down; keep it aside and
      // start from the fallback so the next write heals the store.
      await rename(this.path, `${this.path}.corrupt-${Date.now()}`).catch(() => undefined);
      return this.fallback();
    }
    if (!this.validate(parsed)) return this.fallback();
    return parsed;
  }

  /** Replace the document. Resolves once the new bytes are on disk. */
  async write(value: T): Promise<T> {
    await this.enqueue(() => this.writeNow(value));
    return value;
  }

  /** Read, transform and write under the same lock. */
  async update(transform: (current: T) => T | Promise<T>): Promise<T> {
    let result!: T;
    await this.enqueue(async () => {
      const current = await this.read();
      result = await transform(current);
      await this.writeNow(result);
    });
    return result;
  }

  async clear(): Promise<void> {
    await this.enqueue(() => unlink(this.path).catch(() => undefined));
  }

  private async writeNow(value: T): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const temp = `${this.path}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    const body = `${JSON.stringify(value, null, 2)}\n`;
    await writeFile(temp, body, "utf8");
    await rename(temp, this.path);
  }

  private enqueue<TResult>(task: () => Promise<TResult>): Promise<TResult> {
    const run = this.queue.then(task, task);
    // Keep the chain alive even when a caller's task rejects: the next write
    // still runs, and the caller still sees its own rejection.
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
