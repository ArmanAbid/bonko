import { dayMonthsBack, daysBetween, monthNameMonthsBack, nextMonthlyDay, parseDay } from "../src/lib/dates";
import assert from "node:assert/strict";

const at = (iso: string) => parseDay(iso);

// The current month cannot date something in the future.
assert.equal(dayMonthsBack(at("2026-02-10"), 0, 30), "2026-02-10");
assert.equal(dayMonthsBack(at("2026-02-10"), 0, 5), "2026-02-05");
// Past months use the real month length.
assert.equal(dayMonthsBack(at("2026-02-10"), 1, 31), "2026-01-31");
assert.equal(dayMonthsBack(at("2026-03-15"), 1, 30), "2026-02-28");
assert.equal(dayMonthsBack(at("2024-03-15"), 1, 30), "2024-02-29");
// A year boundary rolls back correctly.
assert.equal(dayMonthsBack(at("2026-01-05"), 1, 20), "2025-12-20");

// Month labels cross the year boundary too.
assert.equal(monthNameMonthsBack(at("2026-01-05"), 1), "December 2025");
assert.equal(monthNameMonthsBack(at("2026-01-05"), 0, "name"), "January");
assert.equal(monthNameMonthsBack(at("2026-10-23"), 3), "July 2026");

// A schedule's next date is never in the past.
assert.equal(nextMonthlyDay(at("2026-12-12"), 30), "2026-12-30");
assert.equal(nextMonthlyDay(at("2026-12-31"), 1), "2027-01-01");
assert.equal(nextMonthlyDay(at("2026-12-01"), 1), "2026-12-01");

assert.equal(daysBetween(at("2026-10-23"), at("2026-10-30")), 7);
assert.equal(daysBetween(at("2026-12-31"), at("2027-01-01")), 1);

console.log("date helpers: all assertions passed");
