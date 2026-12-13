# Project notes

freecode reads this file before every change. Add anything it should always remember about this project.

## Bonko landing page
- React 19 + TypeScript + Tailwind v4 (via @tailwindcss/vite), Bun, vite-plus.
- Design system lives in `src/index.css` (@theme tokens + `.display-*`, `.label`, `.btn`, `.reveal`).
- Fonts self-hosted in `public/fonts` (Bricolage Grotesque display, Instrument Sans body, IBM Plex Mono data).
- Generative engravings in `public/art` are produced by `node scripts/generate-art.mjs` — edit the script, not the SVGs.
- Sections: Hero (centered serif headline + AppWindow product mock), RunStage, Identity, Chain, Footer. No email capture section. The nav CTA is "Get started" → `#/login`; the footer keeps the mailto links.
- Demo interactions are illustrative only: no forms submit, no funds move.
- `bun run lint` crashes in oxc on this VM (known); `bun run build` (tsc + vp build) is the check to use.
- Preview runs through `bun run preview:cloud` (`scripts/dev-preview.mjs`): Vite binds 127.0.0.1:4100 and the script forwards 0.0.0.0:$PORT, because the cloud proxy already owns a socket on 3000.
- Logo is `LogoMark`/`Logo` in `src/components/ui.tsx` (geometric b + mint settlement dot); keep the favicon in sync.
- Identity is wordmark-led: `LogoMark` = bold monoline geometric "b" (5.6 stroke, round terminals) + mint disc in the counter, wordmark lowercase "bonko." with a mint full stop. Favicon is the same glyph knocked out of a pine tile. Keep them in sync.
- Clean direction: near-white paper palette, no mono eyebrow labels, no marquee, no engraved seal/stamp art. `public/art` only holds the fine line field + grain, both from `scripts/generate-art.mjs`.
- Footer is the reference for restraint: centered headline + one pill CTA + underlined links + cropped giant wordmark.
- Buttons are pill-shaped globally (`.btn`), in-app chrome keeps small radii.
- Current page shape (minimal-text direction): Hero (ambient mint aurora, centered Instrument Serif headline, AppWindow unfolds in 3D) -> RunStage (desktop pinned 4-step scroll, mobile stacked) -> Identity (one recipient card morphing Employee/Contractor/Contributor, desktop pinned) -> Chain (dark settlement receipt) -> Footer.
- Scroll engine lives in `src/components/motion.tsx` (`useSectionProgress`, `stage`, `Mask`, `Parallax`, `useInView`); no scroll libraries.
- Section ids used by nav/footer: #run, #people, #cardano, #access.
- Brand palette is pine/mint only (`--color-brand #0d3b2c`, mint `#c7efd9`, accent `#1d7d59`). No orange/copper anywhere; keep avatar tints cool.
- No uppercase mono eyebrow labels, no little status pills, no "01/03" badges — those read as AI-template filler. Statuses are plain text lines with an icon.
- `src/index.css` must keep `@keyframes unfold` (hero product window), `.aurora` (hero wash) and `.hero-title`-era `.intro-line` clip box (needs ~0.16em padding so serif ascenders/italic descenders never clip).
- Hero has pointer parallax (`usePointerTilt` in `Hero.tsx`): the window leans max 2.2deg, disabled for reduced motion and coarse pointers.
- Under `prefers-reduced-motion` the two pinned sections hide and the stacked sequences show instead, so no one scrolls through frozen panels.

## The app (inside the product)
- Lives in `src/app/`. Routed by a tiny hash router (`src/app/router.ts`) — no router dependency. `#/app` never clashes with the landing page anchors.
- `store.tsx` holds all state (people, teams, runs, one-off payments, wallet, policy) and persists to `localStorage` under `bonko.app.v2` (v1 is migrated on first load). `load()` validates the saved state on **shape** (people/runs arrays + wallet), never on counts: a new workspace with zero people or zero runs must survive a reload instead of falling back to the sample. Real logic: checks are derived from the data, 2-of-3 signatures flip a run to approved, settling deducts the batch and mints a receipt. Editing any line of a submitted run reopens it as a draft and clears signatures.
- The workspace runs on a fixed demo clock (`TODAY = "2026-10-23"` in `store.tsx`) so the sample history and the dashboard always line up. Use it for new run dates instead of `new Date()`.
- Pages: `Home` (totals, spend chart, team split, next run, funding, plus a first-run onboarding panel when there are no runs), `Runs`, `RunDetail` (inline run name, amount/basis/reference editing, bulk % adjust with undo, recipients, checks, approvals, receipt, duplicate, labelled Delete), `People` (inline team assignment + edit dialog for pay), `Teams`, `QuickPay`, `Wallets`, `Schedules`, `Settings`. `Shell.tsx` = sidebar/topbar + ⌘K palette.
- Analytics are derived in `src/app/analytics.ts` (`monthlySpend`, `totals`, `teamStats`, `topPaid`) — do not store aggregates in state.
- One-off payments (`solo`) are single-signature transfers that deduct from the wallet immediately; they never go through the run approval flow. They count towards spend and fees.
- App UI kit is `src/app/kit.tsx` (Panel, Btn, Status, Money, Modal, Field…). App chrome uses small radii; the marketing page keeps pills.
- `Panel` must never emit two background or border-colour utilities: it drops its `bg-white`/`border-line` defaults when the caller passes its own. Otherwise Tailwind decides by CSS order and a dark panel can render white with invisible white text (this happened to the funding card).
- Money model: `Line.amount` is base pay; `Line.adjust` is an optional per-person bonus or deduction (`kind`, `mode: pct|ada`, `value`, `reason`). `lineNet()` is the payable figure — totals, funding checks, settlement and CSV all use it. The bulk percentage bar moves base amounts only.
- Teams: one home team per person (`Person.teamId`), so pay and headcount never double-count. Team names are unique — creating an existing name moves the picked people into it. Membership is editable from the Teams page (create modal and per-card picker).
- Runs are scoped at creation through `NewRun.tsx` (`NewRunDialog`): whole company, one specific team, or blank. `createRun({ scope, teamId, name })` stores `Run.scope` and snapshots the matching people into lines, so later team changes never alter an existing run. Entry points: New run (topbar and Runs page), each team card's Run button, and the ⌘K "New payment run" action (which opens the dialog rather than navigating).
- `Run.scope` drives the recipient picker: a team run lists that team first and keeps the rest of the company behind an "Everyone" toggle. Guests added from another team are allowed; the run header chip then reads `Engineering + 1 outside` instead of `only`.
- Deletion rules: drafts, reviews and approved runs can be deleted (confirm modal, then back to the list). Settled runs are kept for the payment record and `deleteRun` refuses them. People are never deleted — `archivePerson` hides them from pickers/directory while past run lines and totals stay intact, with restore from the Archived panel. Deleting a team only unassigns its members.
- `wallet.activity` stores manual deposits/withdrawals; Wallets also derives settled runs and one-offs into one activity feed. Withdrawals are capped at `balance − committed`. The approval threshold (1–3) is editable in Wallets and every approvals copy reads from `wallet.policy.threshold`.
- Every money total (dashboard, team split, run list, wallet committed, receipts, CSV) goes through `lineNet()` so bonuses and deductions never diverge between screens.
- `notices(state)` in `analytics.ts` derives the notification feed (drafts ready to submit, runs awaiting signatures, approved runs, unfunded or empty drafts). The Bell popover marks IDs seen in `localStorage` under `bonko.notices.seen`; there is no push channel.
- The ⌘K palette locks body scroll while open, supports ↑/↓ with `aria-selected`, Enter on the active row, and Escape/click-outside to close (Escape is listened for on `window`, not just the input). Meta/Ctrl+K toggles it. With no query it lists Quick pay, New payment run, Schedules and Settings. The trigger carries `aria-label="Search workspace"` and stays visible on mobile.
- Flow to demo: Overview → October run → Submit for checks → Sign (threshold, default 2) → Settle → receipt. Then try inline amounts, a per-person bonus, Reduce 10% + Undo, Duplicate, a team Run, the ⌘K palette, wallet deposit, and Reset from the sidebar.
- Grid children holding wide tables need `min-w-0`, otherwise mobile pages overflow (fixed once in RunDetail).

## Auth, setup and settings
- `AppRoute.tsx` gates everything: no `session` → `Login`; signed in with `workspace.setupComplete === false` → `Setup`; otherwise `AppShell`. `#/login` and `#/setup` redirect to `#/app` once configured. `src/App.tsx` treats `/login` and `/setup` as app-shell routes (no landing scroll observer) and sets the document title per route.
- Auth is a preview gate only: `signIn(email, name)` stores a `Session` ({ email, name, at }) in state. Any password of 6+ characters passes; there is no password store and nothing leaves the browser. Sign-out clears only `session`, so workspace data is kept and signing back in restores it.
- "Create one" calls `signIn` then `startWorkspace({ mode: "fresh" })`: a new account starts from `emptyState()` (no people/teams/runs/schedules) and must finish setup. "Explore the demo workspace" loads the Northwind seed, marks setup complete and signs in as Lena.
- `Setup.tsx` is a 3-step wizard inside `AuthFrame.tsx` (shared split auth shell): workspace name + start mode → first team and up to 5 people with default pay → funding address, opening balance and signing model (single key, or owner + teammates with a 2-of-N/3-of-N threshold). Sample mode skips steps 2–3. `completeSetup` creates the team, people (generated placeholder wallets/tints), wallet values and `setupComplete: true`; "I'll add people later" jumps to funding and leaves people empty.
- `Settings.tsx`: rename the workspace (`updateWorkspace`), edit the approval policy (`setPolicy`, `addSigner`, `removeSigner`, `setThreshold`), see the signed-in account, reset sample data (`reset` keeps session and workspace name), sign out. Like every money copy, approvals read from `wallet.policy`.
- Approval policy supports a solo wallet: `wallet.policy.signers` holds 1–3 keys, `threshold` is clamped to the key count. `policyLabel()` returns "Single key" for a 1-of-1 and "2-of-3 multisig" otherwise; never hardcode "of 3". Setup step 3 defaults to **Just my key**; multisig adds the owner plus up to two teammates.
- `applyPolicy` (in the provider) is the single path for key-set or threshold changes: signatures from removed keys stop counting on unsettled runs and a run drops back to `review` when it no longer meets the threshold (or moves to `approved` when it now does). Settled runs are never rewritten.
- A workspace with zero runs/no open run must render the `Home` onboarding panel instead of the dashboard; guard `openRun` before reading `lines`.

## Schedules
- `Schedule` = { name, scope, cadence (weekly|biweekly|monthly), nextDate, active, lastRunAt? }. Schedules are definitions only — never auto-sign or auto-settle.
- Due drafts materialize once on app open: a `useRef` guard plus the `state.workspace.setupComplete` dependency creates one draft per active schedule whose `nextDate <= TODAY`, snapshots current `scopeMembers` with their default pay, then advances `nextDate` via `advanceDate`. Reloading must not duplicate drafts. Schedules whose scope currently has **zero people** are skipped entirely (no empty draft, date stays due/overdue) until someone is added.
- `runScheduleNow(id)` creates a draft immediately and advances the date. The Schedules page supports create/edit/pause/resume/delete/run-now, shows active count, next draft, next-30-day default-pay pipeline, and due/overdue labels. Deleting a schedule keeps existing runs.
- New people join a recurring schedule automatically when the next draft is built; archived people are excluded.

## Presentation deck

- `public/deck.html` is a standalone 4-slide deck (cover, what it is, business model, next). It is not part of the React app; Vite serves it at `/deck.html`.
- It shares the landing page's tokens and self-hosted fonts. Navigation: arrow keys / space / dots / swipe on desktop, `F` for fullscreen, browser print produces one 1280x720 page per slide.
- The stage is centred with `top/left 50%` + `translate(-50%,-50%) scale(...)` because grid centring places an oversized 1280px box at the start edge, pushing the slide off-screen on narrow windows.
- Below 780px the deck switches to a stacked, scrollable reading layout (no dots, no swipe); `fit()` and key handlers bail out via `stacked()`.
- Headings use Instrument Serif at tight leading; slide 2's 56px heading needs `line-height: 1.04` (0.98 leaves under 1px of ink between lines).

## Hackathon app (`bonko/`, separate from the root UI mock)
- Real Preprod code: `bonko/frontend` (Vite/React) + `bonko/backend` (Node service) + `bonko/off-chain` (Mesh) + Aiken validator. State is a JSON file store (`backend/data/state.json`), no database.
- Preview is one origin: `node bonko/serve-preview.mjs` serves `frontend/dist` and proxies `/api` to the backend on 8787. Build first with `cd bonko/frontend && VITE_BONKO_API=/ npx vp build`.
- The preview mints an API token at boot, passes it to the backend as `BONKO_API_TOKEN` and injects it on proxied calls. The API therefore only works through the preview; direct calls to 8787 get 401. Never put the token in the frontend bundle.
- `RateLimiter` (`backend/src/ratelimit.ts`, `BONKO_RATE_LIMIT`, default 600/min per socket address) guards provider quota; over budget returns 429 with `Retry-After` and `X-RateLimit-Remaining`.
- Sign-in is browser-only: `/api/state` strips `session` on write and read, so a shared workspace file can never hand someone else's login to a visitor.
- Dates are real, not fixed: `TODAY`/`todayDate()` come from the clock, and the sample workspace is generated relative to it via `frontend/src/lib/dates.ts` (clamped month arithmetic). Never reintroduce hardcoded 2026 dates.
- Payment runs split into transactions of `MAX_OUTPUTS = 10` (`frontend/src/lib/batches.ts`); batches submit in order, the run settles only when all land, and a failure reports "N of M submitted" with a "Retry N left" button. Treasury spends are never split.
- CSV import (`frontend/src/lib/csv.ts` + `CsvImport.tsx`) parses in the browser and only sends wallet addresses to `/api/validate/addresses`. Tests: `npm test` in `bonko/frontend`, `npx vitest run` in `bonko/backend`.
- `bonko/README.md` is the hackathon-facing doc: one-command demo, a real-vs-stubbed table, and three things to try. Keep it honest when features change.
- `node bonko/scripts/smoke-api.mjs [baseUrl]` is a dependency-free, read-only check of a running demo (health, state, address validation, run validation, token gate). Defaults to http://127.0.0.1:3000.
- A clean copy must build in this order: `off-chain` (`npm ci && npm run build`, produces `dist`), then `backend && npm ci` (it symlinks `bonko-off-chain`), then `frontend && npm ci && VITE_BONKO_API=/ npm run build`. `serve-preview.mjs` preflights all three and prints the missing command instead of crashing inside a dependency.
- The pitch deck is `public/deck.html` (7 slides: cover, problem, why-us comparison table, product, business model, vision, close). Copy it to `bonko/frontend/dist/deck.html` to view it through the preview at `/deck.html`; the preview's SPA fallback otherwise serves the app for unknown paths.
- The PDF is generated by printing `public/deck.html` at 1280x720 with `preferCSSPageSize` (`@page` uses `13.3333in 7.5in`). Every slide must report `scrollHeight === 720` in print media or it spills onto an extra page. The comparison table is wrapped in `.matrix-scroll` so phones scroll it sideways instead of overflowing the page.
- `bonko/STATUS.md` is the single source of truth for done vs left. Keep it current: move items between "verified", "not proven" and "not started" rather than adding a second list.
- `off-chain/src/u5c.ts` is a hand-written u5c provider (current `cardano.BigInt` amounts); Mesh's bundled `U5CProvider` mis-decodes them. It implements UTxOs, parameters, cost models, evaluation and submit only. No key here, so it is type-checked but unexercised.
- Payer addresses go through `chain.assertPayer` (key-controlled + backend network), not `assertAddress` — a mainnet wallet in a Preprod workspace must fail before building.
- Approvals are wallet-confirmed: `RunDetail` opens `ApprovalDialog`, which calls `chain.approveRun` → CIP-30 `signData` over a JSON payload. The proof (`signature`, `key`, `address`, `payload`, `networkId`) is stored on the signature; one COSE key can only count once per run so a single wallet cannot satisfy 2-of-N. `signRun` without a proof is legacy data only.
- Anything that only moves the workspace ledger must be disabled and tagged "Soon" — deposit/withdraw in `Wallets.tsx` no longer call `store.deposit`/`withdraw`.
