import { RateLimiter } from "../src/ratelimit.js";
import { describe, expect, it } from "vitest";

describe("RateLimiter", () => {
  it("allows the budget, then refuses and says when to retry", () => {
    const limiter = new RateLimiter(3, 60_000);
    const start = 1_000_000;

    expect(limiter.check("a", start).allowed).toBe(true);
    expect(limiter.check("a", start + 10).allowed).toBe(true);
    const third = limiter.check("a", start + 20);
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);

    const blocked = limiter.check("a", start + 30);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(60);

    // The window resets on its own; no caller has to clear it.
    expect(limiter.check("a", start + 60_001).allowed).toBe(true);
  });

  it("keeps one client's traffic away from another's", () => {
    const limiter = new RateLimiter(1, 60_000);
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 1).allowed).toBe(false);
    expect(limiter.check("b", 1).allowed).toBe(true);
  });

  it("does not grow without bound under made-up clients", () => {
    const limiter = new RateLimiter(5, 1_000, 10);
    for (let i = 0; i < 500; i += 1) limiter.check(`client-${i}`, i);
    // The map is capped, so recent clients still get served.
    expect(limiter.check("client-499", 600).allowed).toBe(true);
  });
});
