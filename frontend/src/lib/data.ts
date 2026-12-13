export type RecipientKind = "Employee" | "Contractor" | "Contributor";

export type Recipient = {
  name: string;
  initials: string;
  role: string;
  kind: RecipientKind;
  basis: string;
  amount: string;
  wallet: string;
  tint: string;
};

export const batch: Recipient[] = [
  {
    name: "Ana Rivera",
    initials: "AR",
    role: "Product designer",
    kind: "Employee",
    basis: "Fixed monthly",
    amount: "4,200.00",
    wallet: "addr1q9…4f2c",
    tint: "#d7e3cd",
  },
  {
    name: "Milo Chen",
    initials: "MC",
    role: "Brand studio",
    kind: "Contractor",
    basis: "Milestone 2",
    amount: "1,850.00",
    wallet: "addr1q8…b71e",
    tint: "#dce7df",
  },
  {
    name: "Priya Nair",
    initials: "PN",
    role: "Docs contributor",
    kind: "Contributor",
    basis: "Per contribution",
    amount: "620.00",
    wallet: "addr1q9…8d30",
    tint: "#d9e0ec",
  },
  {
    name: "Tomas Okafor",
    initials: "TO",
    role: "Platform engineer",
    kind: "Employee",
    basis: "Fixed monthly",
    amount: "5,400.00",
    wallet: "addr1q8…2a94",
    tint: "#dbe5ec",
  },
  {
    name: "Lena Vogt",
    initials: "LV",
    role: "Finance ops",
    kind: "Employee",
    basis: "Fixed monthly",
    amount: "3,900.00",
    wallet: "addr1q9…c118",
    tint: "#dce6dc",
  },
];

export const runSteps = [
  {
    id: "prepare",
    number: "01",
    title: "Prepare",
    summary: "Build the run from your people, not a spreadsheet.",
    detail:
      "Import a CSV or add recipients one at a time. Salary, milestones, retainers and one-offs sit in the same batch.",
    checks: ["24 recipients", "3 payment bases", "2 assets"],
  },
  {
    id: "check",
    number: "02",
    title: "Check",
    summary: "Catch the expensive mistakes before anyone signs.",
    detail:
      "Bonko validates every address, totals the run against your funding wallet and flags anything that needs a second look.",
    checks: ["Address format", "Duplicate wallets", "Fundable total"],
  },
  {
    id: "authorize",
    number: "03",
    title: "Authorize",
    summary: "The right people sign, in the right order.",
    detail:
      "Approval policies decide who signs. Signers use their own Cardano wallet, so keys never touch Bonko.",
    checks: ["2 of 3 required", "Role separation", "Wallet signatures"],
  },
  {
    id: "reconcile",
    number: "04",
    title: "Reconcile",
    summary: "Close the month with a receipt, not a hunt.",
    detail:
      "Every payout comes back with its transaction hash, block and fee, ready to export to your ledger or accounting tool.",
    checks: ["Tx receipt", "Per-recipient refs", "CSV export"],
  },
] as const;

export const recipientProfiles = [
  {
    kind: "Employee" as RecipientKind,
    title: "Salary, on a schedule",
    person: "Ana Rivera",
    role: "Product designer",
    initials: "AR",
    tint: "#d7e3cd",
    amount: "4,200.00 ADA",
    fields: [
      ["Pay basis", "Fixed monthly"],
      ["Asset", "ADA"],
      ["Schedule", "Last Friday"],
    ],
    note: "One record, reused every cycle.",
  },
  {
    kind: "Contractor" as RecipientKind,
    title: "Milestones, invoices, day rates",
    person: "Milo Chen",
    role: "Brand studio",
    initials: "MC",
    tint: "#dce7df",
    amount: "1,850.00 ADA",
    fields: [
      ["Pay basis", "Milestone"],
      ["Reference", "INV-0142"],
      ["Asset", "ADA"],
    ],
    note: "Attach the invoice, keep the context.",
  },
  {
    kind: "Contributor" as RecipientKind,
    title: "One-offs and recurring contributors",
    person: "Priya Nair",
    role: "Docs contributor",
    initials: "PN",
    tint: "#d9e0ec",
    amount: "620.00 ADA",
    fields: [
      ["Pay basis", "Per contribution"],
      ["Asset", "USDC"],
      ["Tag", "Community"],
    ],
    note: "No employment record required.",
  },
];
