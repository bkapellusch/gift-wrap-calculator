# Gift Wrap Calculator Backlog

Derived from [README.md](README.md). Items are ordered by roadmap phase. Within each phase, they run in suggested build order. Size is S, M or L.

## Phase 0: Foundations
| # | Item | Size |
|---|------|------|
| 0.1 | ~~DONE~~ Decided: Vue 3 app (not desktop), with the engine as a standalone TypeScript module in `src/engine`. Backend deferred until product lookup needs one; the engine has no UI or provider dependencies | S |
| 0.2 | Set up CI with build, lint and unit tests, and keep secrets out of source control (user-secrets or env vars, `.gitignore`) | S |
| 0.3 | PARTIAL (Box, Gift, Allowances, SheetOption done). Define the domain model: Box, Gift, Roll, Leftover Sheet, Sheet Requirement, Layout and Placement. Store all values in one internal unit | M |
| 0.4 | Spike: physically wrap 3-5 representative boxes to validate the seam and end-fold formula (C/2 per end plus margin) | M |

## Phase 1: Manual entry and sheet calculation (MVP)
- [x] **1.1** Unit handling: inches and cm, with conversion and display rounding (S)
- [x] **1.2** Sheet-size calculator: `2(B+C)+seam` by `A+2×end`, with configurable seam and end allowances (M)
- [x] **1.3** Enumerate distinct axis permutations (A/B/C) and sheet rotations. Dedupe symmetric boxes (M)
- [x] **1.4** Unit tests with known box sizes, permutations, quantities and conversions (M)
- [x] **1.5** UI: gift list form with name, L×W×H, quantity, unit toggle and validation (M)
- [x] **1.6** UI: roll entry with width and available length (S)
- [x] **1.7** Results summary: paper required and per-gift sheet size (S)
- [x] **1.8** Edit and recalculate flow (S)
- [x] **1.9** Error handling for missing dimensions and boxes wider than any roll (S)

## Phase 2: Multi-gift optimizer and diagrams
- [x] **2.1** Sequential-cut baseline, which is also the comparison benchmark (M)
- [x] **2.2** Deterministic heuristic: shelf/guillotine strip packing across the whole gift list, choosing orientation per gift (L)
- [x] **2.3** Layout validator: no overlaps, everything within paper bounds, every gift placed. Used in tests and at runtime (M)
- [x] **2.4** Objective ordering: wrap all gifts, then minimize roll length, then waste and cut complexity (M)
- [ ] (partial: consumed paper, utilization and unplaced gifts shown; waste vs remnant split and rolls-needed still open) **2.5** Report: paper used, rolls needed, utilization, waste, and unfittable gifts listed explicitly (M)
- [x] **2.6** SVG cutting diagram: scaled, labeled and dimensioned, with placement instructions for each box (L)
- [x] **2.7** Property/fuzz tests of the optimizer against the validator and the baseline (M)
- [ ] (partial: shelf layouts are always straight-cut, but cut count is not an objective) **2.8** Guillotine/straight-cut preference as a secondary objective (M)

## Phase 3: Inventory and persistence
- [x] **3.1** Persistence for rolls, leftovers and gifts. Done as versioned JSON in browser localStorage, not SQLite (M)
- [x] **3.2** Roll CRUD: name, width and remaining length (M)
- [x] **3.3** Leftover sheet tracking, with the optimizer able to place gifts on leftovers first (L)
- [x] **3.4** Distinguish reusable remnants from discarded waste, with a configurable minimum usable size (S)
- [x] **3.5** Per-gift paper restriction (S)
- [x] **3.6** "Confirm actual cuts" flow that updates inventory and creates new leftovers (M)
- [x] **3.7** Multi-roll optimization (done); buying is a suggestion of how much more of an existing roll to buy (M)
- [x] **3.8** Estimate a roll's remaining length by weighing a sample, the empty core and the roll (`src/engine/weigh.ts`, `WeighRoll.vue`). Gives a worst-case range; remembers the sample and core per roll. Not yet checked against a real roll (M)

## Phase 4: Product lookup
- [x] **4.1** Spike (see [docs/provider-research.md](docs/provider-research.md)): Brickset box dimensions confirmed with a real key (units very likely cm, unmeasured); Cloudflare blocks curl, so server access needs checking with Brickset; BrickLink and Rebrickable not assessed (M)
- [x] **4.2** Provider abstraction interface (done: `src/lookup/types.ts`, empty provider list in `providers.ts`). Research says lookups need a small server-side proxy (hidden key, undocumented CORS, per-IP limits) (S)
- [x] **4.3** LEGO set number lookup through a local server endpoint (`server/bricksetProxy.ts`, served by the Vite dev and preview servers) that holds the key. Verified end to end against the live API with set 75192-1. Only works under `npm run dev` or `npm run preview`; a deployed static site would need its own server (M)
- [x] **4.4** Barcode lookup (UPC-A, EAN-13, EAN-8, GTIN-14, check digit verified) through UPCitemdb's free plan, via `server/upcitemdbProxy.ts`. Verified end to end. Its sizes are free text from shop listings and may be the item, not the box, so they are "low" confidence (M)
- [x] **4.6** Dimension provenance: store source and confidence, allow manual override (M)
- [x] **4.7** Local cache of verified measurements (M)
- [x] **4.8** Graceful fallback to manual entry on failure, missing data or rate limits (S)
- [x] **4.9** Secure API credential handling: the key lives in `.env.local` (git-ignored) and is read only by the dev server; an optional key pasted in the page is kept in browser storage (S)

## Phase 5: Mobile and printing
- **5.3** Responsive and PWA layout, tested on a phone (M)
- **5.4** Printable cut plan, with print output matching on-screen dimensions (M)
- **5.5** A test or check that the printed and on-screen diagrams match the calculated cuts (S)

## Phase 6: Advanced
- **6.2** OR-Tools CP-SAT solver with a time bound. Report optimality only when proven (L)
- **6.3** Compare the solver against the heuristic and baseline (M)
- **6.4** Alternative wrapping techniques, such as diagonal or pleated (L)
- **6.5** Non-rectangular items (cylinders and similar), if there is demand (L)

## Cross-cutting and open questions
- Decide whether the API is needed. Phase 1-3 run client-side; research says Phase 4 lookups need a small server-side proxy.
- Decide whether a user's inventory and cache are single-user and local, or whether accounts are needed.
- Define the default seam overlap and margin values, based on the Phase 0 physical test.
- Decide how to handle a gift that fits on a leftover sheet but is awkward to wrap.
- Check provider licensing before caching or redistributing dimension data. Brickset's caching terms are not stated in the docs read.

## Suggested first sprint
0.1, 0.3, 1.1, 1.2, 1.3 and 1.4. That gives a tested engine core with no UI, plus the physical wrap test (0.4) in parallel to settle the default allowances.
