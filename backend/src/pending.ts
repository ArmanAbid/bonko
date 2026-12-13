/**
 * Pending transactions: what the backend built and is waiting for a wallet to
 * sign. Each build is written to disk keyed by its body hash, so signing can
 * happen in another tab (or after a restart) and the submit endpoint can prove
 * the signed bytes are the same body the review screen showed.
 */

import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Network } from "bonko-off-chain";

import { badRequest, notFound } from "./errors.js";

export type PendingKind =
  | "direct"
  | "treasury-deploy"
  | "treasury-fund"
  | "treasury-spend"
  | "treasury-close";

export type PendingTx = {
  hash: string;
  kind: PendingKind;
  /** Unsigned transaction CBOR, as handed to the wallet. */
  cbor: string;
  createdAt: string;
  network: Network;
  /** The summary the review screen rendered; echoed on submit. */
  summary: unknown;
  status: "built" | "submitted";
  submittedHash?: string;
  submittedAt?: string;
};

const HASH = /^[0-9a-fA-F]{8,64}$/;

export class PendingStore {
  constructor(private readonly directory: string) {}

  async save(tx: PendingTx): Promise<PendingTx> {
    if (!HASH.test(tx.hash)) throw badRequest(`Invalid transaction hash: ${tx.hash}`);
    await mkdir(this.directory, { recursive: true });
    const path = join(this.directory, `${tx.hash.toLowerCase()}.json`);
    await writeFile(path, `${JSON.stringify(tx, null, 2)}\n`, "utf8");
    return tx;
  }

  async get(hash: string): Promise<PendingTx> {
    if (!HASH.test(hash)) throw badRequest(`Invalid transaction hash: ${hash}`);
    const path = join(this.directory, `${hash.toLowerCase()}.json`);
    try {
      const parsed = JSON.parse(await readFile(path, "utf8")) as PendingTx;
      if (parsed?.hash?.toLowerCase() !== hash.toLowerCase()) throw new Error("mismatch");
      return parsed;
    } catch (error) {
      if (error instanceof Error && error.message === "mismatch") {
        throw notFound(`No build is stored for transaction ${hash}`);
      }
      throw notFound(`No build is stored for transaction ${hash}`);
    }
  }

  async markSubmitted(hash: string, submittedHash: string): Promise<PendingTx> {
    const pending = await this.get(hash);
    const next: PendingTx = {
      ...pending,
      status: "submitted",
      submittedHash,
      submittedAt: new Date().toISOString(),
    };
    await this.save(next);
    return next;
  }

  /** Remove builds older than `ttlMs`; called opportunistically on startup. */
  async prune(ttlMs: number): Promise<number> {
    let removed = 0;
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch {
      return 0;
    }
    const cutoff = Date.now() - ttlMs;
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const path = join(this.directory, name);
      try {
        const info = await stat(path);
        if (info.mtimeMs < cutoff) {
          await unlink(path);
          removed += 1;
        }
      } catch {
        // A file that disappears between readdir and stat is already gone.
      }
    }
    return removed;
  }
}
