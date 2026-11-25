# ExploreX India demo walkthrough

This guide separates the checked-in source-backed destination walkthrough from the deterministic browser fixtures. It does not use real user profiles, provider inventory, community reviews, or production data.

## 1. Run the app locally

Requirements: Node.js 20+, npm, and a disposable Clerk development application. PostgreSQL is needed for database-backed planner, account, and persistence flows; public destination datasets fall back to checked-in JSON when the database is unavailable. Copy `.env.example` to `.env`, then fill the Clerk keys and local database URLs. Do not use production credentials or a production database.

```powershell
npm ci
Copy-Item .env.example .env
npm run db:generate
npm run db:deploy
npm run dev
```

The documented migration command applies all committed migrations to the database named by `DIRECT_URL`. Use a local database you can safely reset. Clerk keys are needed by the app shell and protected pages. `OPENROUTER_API_KEY` is needed for actual model calls; it is not needed by the mocked E2E journey.

## 2. Browse verified destination data

1. Open `http://localhost:3000/explore-india`.
2. Open Jaipur and inspect the visible source links and dataset status.
3. The checked-in data contains Jaipur identity and four place names: Amber Palace, City Palace, Jantar Mantar, and Hawa Mahal.
4. Confirm that the page reports absent attraction coordinates, opening hours, prices, and accommodation/restaurant inventory instead of filling them with sample facts.

This is the source-backed part of the showcase. Other catalog IDs do not mean those destinations have reviewed guides.

## 3. Run the deterministic itinerary and community workflow

The Playwright test fills a Delhi-to-Jaipur request for two travelers, one day, and a 10,000 INR budget. It intercepts `/api/aimodel` and returns `testPlan` after running the deterministic optimizer in-process. `Test Heritage Hotel`, `Test Heritage Site`, the test citation, saved trip, and `Test community place` are fixtures. The E2E checks that they are presented as fixtures, that the UI shows route and estimated budget panels, and that editing and saving controls respond.

The second test uses API fixtures to exercise trip sharing and revocation, completed-trip feedback consent, and save/remove/report actions for a community discovery. Its fake user and report/feedback responses are intercepted; they do not create database rows or represent real people, visits, or reviews.

To run the browser suite, use a disposable Clerk test account or a locally stored Playwright session file. Never commit the session file. From PowerShell:

```powershell
$env:E2E_EMAIL = "your-disposable-clerk-test-account@example.test"
$env:E2E_PASSWORD = "your-disposable-test-password"
npx playwright install chromium
npm run test:e2e
```

Alternatively, set `E2E_AUTH_STATE` to a Playwright storage-state file for a disposable test account. If credentials are unavailable, run `npm run test:e2e -- --list` to confirm discovery; that does not execute the journey. In this checkout, the authenticated browser journey has not run because no disposable Clerk auth state/account is configured.

The test fixture demonstrates presentation and UI behavior, not a source-backed plan. The real LangGraph planner currently abstains with `insufficient_evidence` because five Jaipur name/identity documents cannot support its complete-plan evidence requirements. Do not use the fixture as a customer itinerary or screenshot it without the fixture labels.

## 4. Engineering evidence and what the demo does not measure

- Unit and mocked route suite: 170 tests across 33 files passed in the recorded audit run.
- Offline RAG evaluator: five supported name/identity lookups had keyword Recall@5 and MRR of 1.00 in its eight-query set; three queries target missing evidence and must abstain. This is a tiny lexical regression set, not India-wide or semantic retrieval accuracy.
- The itinerary optimizer has deterministic unit coverage for route ordering, scheduling, constraints, and budget allocation. The E2E fixture invokes the optimizer for its sample UI response.
- No application latency, throughput, LCP, INP, CLS, or live provider cost measurement is recorded. Cost fields remain unknown when provider usage/pricing is missing.
- Integration database tests, authenticated E2E, restore rehearsal, and live-provider smoke tests remain pending or blocked as recorded in [FINAL-QUALITY-REPORT.md](FINAL-QUALITY-REPORT.md).

No real screenshots are checked in. The architecture diagrams in [ARCHITECTURE.md](ARCHITECTURE.md) are the reviewed visual material for this portfolio snapshot. Capture product screenshots only after running the local flow and keep test fixtures visibly labeled.
