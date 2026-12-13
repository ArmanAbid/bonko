/**
 * A fixed-window request budget per client.
 *
 * The backend forwards real work to a chain provider, so an accidental loop or
 * a shared link should not be able to spend someone's quota in a minute. This is
 * deliberately small: one counter per client, reset at the window boundary, with
 * a bounded map so a scan of fake addresses cannot grow memory without limit.
 *
 * Not a substitute for authentication — it only limits how fast a caller can ask.
 */

export type LimitResult = {
  allowed: boolean;
  /** Requests left in the current window. */
  remaining: number;
  /** Seconds until the window resets; use it for `Retry-After`. */
  retryAfter: number;
};

export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    /** Requests allowed per client per window. */
    private readonly limit: number,
    /** Window length in milliseconds. */
    private readonly windowMs = 60_000,
    /** Oldest entries dropped once the map is this large. */
    private readonly maxClients = 2_000,
  ) {}

  check(client: string, now = Date.now()): LimitResult {
    const entry = this.hits.get(client);
    if (!entry || entry.resetAt <= now) {
      this.store(client, { count: 1, resetAt: now + this.windowMs }, now);
      return {
        allowed: true,
        remaining: Math.max(0, this.limit - 1),
        retryAfter: 0,
      };
    }

    if (entry.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    entry.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - entry.count),
      retryAfter: 0,
    };
  }

  /** Drop expired windows; called on insert when the map is full. */
  private store(client: string, value: { count: number; resetAt: number }, now: number) {
    if (this.hits.size >= this.maxClients) {
      for (const [key, entry] of this.hits) {
        if (entry.resetAt <= now) this.hits.delete(key);
      }
      // Still full of live clients: forget the oldest inserts (map order).
      while (this.hits.size >= this.maxClients) {
        const oldest = this.hits.keys().next().value;
        if (oldest === undefined) break;
        this.hits.delete(oldest);
      }
    }
    this.hits.set(client, value);
  }
}
