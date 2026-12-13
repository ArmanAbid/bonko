/**
 * Date helpers for the workspace.
 *
 * The sample workspace is generated relative to the real date, so the demo
 * history never drifts into the past. Month arithmetic is done on local dates
 * and always clamped: asking for "the 30th of February" gives the 28th (or
 * 29th), and asking for a day later this month that has not happened yet gives
 * today.
 */

export function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Parse an ISO day (`2026-10-23`) as local noon, so time zones cannot shift it. */
export function parseDay(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12);
}

/** A day in the month `monthsBack` before `now`, clamped to a real date. */
export function dayMonthsBack(now: Date, monthsBack: number, day: number): string {
  const month = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  // The current month only exists up to today.
  const cap = monthsBack <= 0 ? Math.min(now.getDate(), lastDay) : lastDay;
  return isoDate(new Date(month.getFullYear(), month.getMonth(), Math.min(Math.max(day, 1), cap)));
}

/** "October 2026", or just "October", for the month `monthsBack` before `now`. */
export function monthNameMonthsBack(
  now: Date,
  monthsBack: number,
  style: "full" | "name" = "full",
): string {
  const month = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return month.toLocaleString(
    "en-US",
    style === "full" ? { month: "long", year: "numeric" } : { month: "long" },
  );
}

/** The next time `day` comes around, never before `now`. */
export function nextMonthlyDay(now: Date, day: number): string {
  const month = new Date(now.getFullYear(), now.getMonth(), day);
  const target =
    month.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      ? new Date(now.getFullYear(), now.getMonth() + 1, day)
      : month;
  return isoDate(target);
}

/** Whole days from `from` to `to`, ignoring the time of day. */
export function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}
