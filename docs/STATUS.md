Intent is agreed. The MVP spec is in `docs/spec.md`. The chosen look is mockup 2, the Rail, in `docs/mockups/2-rail.png`.

The build plan is in `docs/plan.md` (eight phases, from the shell through the dashboard).

## Setup (one time)

1. Install [Node.js](https://nodejs.org/) (24 or later; 26 LTS preferred) and [uv](https://docs.astral.sh/uv/).
2. From the repo root: `npm install` (installs the frontend workspace and runs `uv sync` for Python deps).
3. Start the app: `npm run dev` (API on port 8000, Vite on 5173, opens the dashboard).

Useful halves for tests or separate terminals:

- `npm run dev:api` — FastAPI only
- `npm run dev:web` — Vite only (proxies `/api` to the API)
- `npm run seed` — wipe and reload sample data (stop `npm run dev` first if the DB is locked)
- `npm test` — pytest, then Vitest, then Playwright (exits non-zero if any fail; see `AGENTS.md`)

## Progress

- **Phase 1 — Commands and shell:** done. Root scripts, FastAPI health endpoint, Vite React shell with left nav, offline banner, dashboard date/greeting, and phase 1 tests (health, greeting, e2e shell).
- **Phase 2 — Database, clock, and sample data:** done. SQLite tables, `today()` / `ACCOUNTABLE_TODAY`, stage probabilities and expected-revenue helper, startup seed when the DB is empty, `npm run seed`, `GET /api/meta`, and clock/seed pytest coverage.
- **Phase 3 — Organizations:** done. Organization module and `/api/organizations` routes (list counts, detail with contacts/deals, create/update with website scheme, delete preview/unlink). Shared frontend API client, money/search helpers, DataTable, Dialog, ConfirmDelete, Notice. Organizations table and record pages with search/sort/create/edit/delete. Pytest, Vitest (money/search), and organizations e2e.
- **Phase 4 — Contacts:** done. Contact module and `/api/contacts` routes (status filter, org name on list, detail with main-contact deals, email validation, delete preview clearing `main_contact_id` and contact activities). Contacts table with status chips (counts from full list), search, create/edit/delete; contact record with status pill, org link or “No organization”, mailto, deals list, timeline placeholder. Pytest and contacts e2e.
- **Phase 5 — Deals and stage changes:** done. `change_stage` in `backend/stages.py` is the only writer of `stage_changes` and win/loss/reopen rules. Deal module and `/api/deals` routes (CRUD, delete-preview, `POST /deals/{id}/move` with pipeline totals and notice fields). Deals table (close-date sort with undated last, Late badge, Set by hand), deal record (stage row, Mark won/lost via move, facts, notices), DealForm (org required, orphan re-link, hand-set probability). Pytest `test_deals`/`test_move`, Vitest stages/dates, e2e `deals.spec.ts`.
- **Phase 6 — Activities and timelines:** done. `backend/activities.py` (exactly one parent, create/update/delete, follow-up done rules, deal and contact timelines, follow-ups and recent activity helpers). Routes `POST/PATCH/DELETE /api/activities`, `GET /contacts/{id}/timeline`, `GET /deals/{id}/timeline`. Minimal `GET /api/dashboard` with `follow_ups` and `recent_activity` (other figure keys stubbed for phase 8). Shared `Timeline` and `ActivityForm`; Contact and Deal pages log/edit/delete and mark follow-ups done. Dashboard rail shows Follow-ups and Recent activity. Pytest `test_activities`, e2e `activities.spec.ts`.
- **Phase 7 — Pipeline:** done. Board at `/pipeline` with six columns (dnd-kit pointer + keyboard), column add, search that filters cards without changing totals, optimistic open/column figures via `money.ts` / `stages.ts`, drops only through `POST /deals/{id}/move`. Vitest optimistic totals coverage; e2e `pipeline.spec.ts` (cross-column, reorder+reload, keyboard, column add, search totals).
- **Phase 8 — Dashboard and the finished pass:** done. Full `GET /api/dashboard` (12-month revenue/deals charts with zero months, open pipeline + expected revenue, funnel by open stage, follow-ups, recent activity). Rail dashboard UI with Recharts line/bar charts, funnel, four figures, follow-up checkbox, loading skeletons. Pytest `test_dashboard.py` (7), e2e `dashboard.spec.ts` (2) + startup figures non-empty. `npm test` green.

## Finished pass

Founder browser pass on a seeded DB (`ACCOUNTABLE_TODAY=2026-06-15`): dashboard (figures, revenue line, deals bars, funnel, mark follow-up done), pipeline board, deals (search, open record, log activity), contacts (sort, create, search, delete), organizations (edit). Console was clean (no app errors). Drag across columns covered by Proof `e2e/pipeline.spec.ts` in the same green `npm test` run.

Dashboard and pipeline visuals aligned to mockup 2 (Rail): open-count chip, Search deals placeholder, stage pill/button weight, nav spacing, circular activity icons, tinted rail rows, who+when on one line. Comparison shots in `compare/` (intentional Phase 8 visual QA; not listed in `docs/plan.md`’s file table).

## Review findings (`mvp` vs `main`, per `docs/REVIEW.md`)

Recorded from the branch review (style skipped). Fix status below.

### Important

1. **Won/Lost create skipped win/loss side effects** — `create_deal` into Won/Lost forced probability only; it did not set close date to today or promote a Lead/Qualified main contact to Customer (moves via `change_stage` did). Dashboard revenue needs a Won close date. **Fixed:** `apply_closed_stage_rules` shared by create and `change_stage`; pytest `test_create_at_won_*` / `test_create_at_lost_*`.

### Nits

1. **Optimistic move to Won/Lost omitted `close_date`** — board briefly showed the old expected date. **Fixed:** optimistic path sets close date from `/api/meta` today.
2. **`compare/` outside plan file list** — kept on purpose for mockup alignment shots; noted above.
3. **Pydantic listed but unused in routes** — routes used raw `request.json()`. **Fixed:** `backend/payloads.py` bodies on write routes; business field checks stay in modules.

### Re-test

`npm test` green after fixes: 50 pytest, 12 Vitest, 15 Playwright. (First e2e run hit empty follow-ups from a dirty reused `/tmp` e2e DB; cleared DB and ports 8010/5174, then full suite passed.)
