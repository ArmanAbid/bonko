/**
 * CSV import: parse a recipient sheet into rows Bonko can turn into a run.
 *
 * Deliberately dependency-free and synchronous. Parsing happens in the browser;
 * only the addresses are sent to the backend for a checksum/network check. Names,
 * amounts and references never leave the page.
 */

/** Column roles we understand. `ignore` keeps a column out of the import. */
export type ColumnRole = "name" | "wallet" | "amount" | "basis" | "reference" | "ignore";

export const COLUMN_ROLES: { role: ColumnRole; label: string }[] = [
  { role: "name", label: "Name" },
  { role: "wallet", label: "Wallet address" },
  { role: "amount", label: "Amount (ADA)" },
  { role: "basis", label: "Pay basis" },
  { role: "reference", label: "Reference" },
  { role: "ignore", label: "Skip" },
];

const DELIMITERS = [",", ";", "\t"] as const;

/**
 * Split one CSV document into rows. Handles quoted fields, doubled quotes
 * (`""`), embedded newlines inside quotes, and CRLF. The delimiter is whichever
 * characters separate cells consistently outside quotes.
 */
export function parseCsv(text: string): { rows: string[][]; delimiter: string; error?: string } {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const delimiter = detectDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i]!;

    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const cleaned = rows
    .map((cells) => cells.map((value) => value.trim()))
    .filter((cells) => cells.some((value) => value.length > 0));

  if (cleaned.length === 0) {
    return { rows: [], delimiter, error: "That file is empty." };
  }

  return { rows: cleaned, delimiter };
}

/** Pick the delimiter that appears a consistent number of times per row. */
function detectDelimiter(text: string): string {
  const sample = text.split("\n").filter((line) => line.trim()).slice(0, 8);
  if (sample.length === 0) return ",";

  let best = ",";
  let bestScore = -1;
  for (const candidate of DELIMITERS) {
    const counts = sample.map((line) => countOutsideQuotes(line, candidate));
    const max = Math.max(...counts);
    if (max === 0) continue;
    // Reward a delimiter that splits the header into several columns and keeps
    // rows consistent; penalise noise.
    const consistent = counts.filter((n) => n === max).length;
    const score = max * 10 + consistent;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function countOutsideQuotes(line: string, delimiter: string): number {
  let quoted = false;
  let count = 0;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) count += 1;
  }
  return count;
}

/** True when the first row looks like labels rather than data. */
export function looksLikeHeader(row: string[]): boolean {
  if (row.length === 0) return false;
  const cells = row.map((cell) => cell.trim());
  const tokenish = (cell: string) => /^addr1|^addr_test1/i.test(cell) || /^[\d.,\s]+$/.test(cell);
  const known = cells.filter((cell) =>
    /name|person|recipient|employee|contractor|wallet|address|amount|ada|pay|salary|basis|type|reference|memo|note|invoice/i.test(
      cell,
    ),
  ).length;
  if (known >= 2) return true;
  return cells.every((cell) => cell.length > 0 && !tokenish(cell)) && known >= 1;
}

/** Guess a column role from its header label. */
export function suggestRole(label: string): ColumnRole {
  const value = label.trim().toLowerCase();
  if (!value) return "ignore";
  // "wallet name" is a name, not an address — check the address hints first only
  // when the label itself looks like an address column.
  if (/^(wallet|address|addr|cardano|payment address)\b|wallet address|cardano wallet/.test(value)) {
    return "wallet";
  }
  if (/amount|ada|salary|pay(?! basis)|total|sum|lovelace/.test(value)) return "amount";
  if (/basis|type|kind|cadence|frequency|period/.test(value)) return "basis";
  if (/reference|memo|note|invoice|ref\b|description/.test(value)) return "reference";
  if (/name|person|recipient|employee|contractor|who/.test(value)) return "name";
  return "ignore";
}

/**
 * Default column map from a header row. Falls back to position: name, wallet,
 * amount — the order most payroll sheets use.
 */
export function defaultMapping(header: string[], width: number): ColumnRole[] {
  const map: ColumnRole[] = header.map((label) => suggestRole(label));
  const has = (role: ColumnRole) => map.includes(role);
  const seen = new Set<ColumnRole>();
  const deduped = map.map((role) => {
    if (role === "ignore") return role;
    if (seen.has(role)) return "ignore";
    seen.add(role);
    return role;
  });

  if (!has("wallet")) {
    const slot = deduped.findIndex((role) => role === "ignore");
    if (slot !== -1) deduped[slot] = "wallet";
  }
  if (!has("name")) {
    const slot = deduped.findIndex((role) => role === "ignore");
    if (slot !== -1) deduped[slot] = "name";
  }
  if (!has("amount")) {
    const slot = deduped.findIndex((role) => role === "ignore");
    if (slot !== -1) deduped[slot] = "amount";
  }
  return deduped.slice(0, width);
}

/**
 * Read an ADA figure out of a spreadsheet cell. Accepts `1,200.50`, `1200,50`,
 * `"1 200"`, and a trailing `ADA`. Returns `null` when it is not a number.
 */
export function parseAmount(raw: string): number | null {
  let value = raw
    .replace(/ada|₳|\$/gi, "")
    .replace(/\s|\u00a0/g, "")
    .replace(/^\+/, "")
    .trim();
  if (!value) return null;

  const hasComma = value.includes(",");
  const hasDot = value.includes(".");
  if (hasComma && hasDot) {
    // Whichever separator comes last is the decimal separator.
    if (value.lastIndexOf(",") > value.lastIndexOf(".")) {
      value = value.replace(/\./g, "").replace(",", ".");
    } else {
      value = value.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = value.split(",");
    const decimal = parts.length === 2 && parts[1]!.length !== 3;
    value = decimal ? value.replace(",", ".") : value.replace(/,/g, "");
  }

  if (!/^-?\d+(\.\d+)?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100) / 100;
}

export type DraftRow = {
  /** 1-based row number in the original sheet, header included. */
  line: number;
  name: string;
  wallet: string;
  amount: number | null;
  basis: string;
  reference: string;
  /** Set when the row cannot be imported, whatever the chain says. */
  problem?: string;
};

export type ImportRow = {
  name: string;
  wallet: string;
  amount: number;
  basis?: string;
  note?: string;
};

/** Apply a column map to parsed rows, keeping row numbers for the error report. */
export function buildDrafts(rows: string[][], mapping: ColumnRole[], firstDataLine: number): DraftRow[] {
  const cell = (row: string[], role: ColumnRole) => {
    const index = mapping.indexOf(role);
    return index === -1 ? "" : (row[index] ?? "");
  };

  const seen = new Map<string, number>();

  return rows.map((row, offset) => {
    const line = firstDataLine + offset;
    const name = cell(row, "name").trim();
    const wallet = cell(row, "wallet").trim();
    const rawAmount = cell(row, "amount").trim();
    const basis = cell(row, "basis").trim();
    const reference = cell(row, "reference").trim();
    const amount = parseAmount(rawAmount);

    let problem: string | undefined;
    if (!name) problem = "Missing name";
    else if (!wallet) problem = "Missing wallet address";
    else if (amount === null) problem = rawAmount ? `"${rawAmount}" isn't an amount` : "Missing amount";
    else if (amount === 0) problem = "Amount is zero";

    if (wallet) {
      const key = wallet.toLowerCase();
      const first = seen.get(key);
      if (first !== undefined) problem = problem ?? `Same address as row ${first}`;
      else seen.set(key, line);
    }

    return { line, name, wallet, amount, basis, reference, ...(problem ? { problem } : {}) };
  });
}
