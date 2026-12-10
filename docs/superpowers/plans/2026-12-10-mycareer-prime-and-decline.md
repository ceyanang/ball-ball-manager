# MyCareer Prime + Age Decline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the followed MyCareer player a purchasable four-year "prime" (sim-only boost) and a real, untrainable age decline from about 30 that lowers each rating's ceiling.

**Architecture:** The training ceiling already is `careerBuild.max[k]` (`groupRoom` in `training.ts`), so decline lowers both `ratings[k]` and `careerBuild.max[k]` by the same points and records them in a new optional `CareerBuild.lost`. `careerOvr` is re-anchored on the pre-decline max (`max + lost`) so lost points show up as lower OVR instead of being re-normalised away. Prime is optional `CareerState.prime` plus a sim-only multiplier carried by `CareerMods`, like badges and play styles.

**Tech Stack:** TypeScript, Vitest, React (Development screen), pure-TS engine (no `Math.random`, use `Rng`).

**Spec:** `docs/superpowers/specs/2026-12-10-mycareer-prime-and-decline-design.md`

## Global Constraints

- Prime costs 100 SP, bought at age 22-28, lasts 4 seasons, once per career.
- Prime boost is about +20% scoring (20 ppg to about 25), assists and rebounds about +1 to 2 by archetype; scales with usage and role; sim-only, never edits stored ratings or OVR.
- Decline starts around 30; a 99 OVR (all ratings at max, durability under 70) is about 89 at 36.
- Decline model A: every rating loses the same points as its ceiling; no squeeze of high ratings.
- Athletic ratings (`ATHLETIC` set in `growth.ts`) lose faster; `overallDurability` of 70 or higher slows loss; nothing trains lost points back.
- Exit hit: leaving a prime at 30 or later costs 2 extra points on every rating per prime year spent past age 29 (athletic more, durability softens); none if the prime ends before 30.
- GM leagues and non-career players are untouched. Engine stays free of React/DOM/`Math.random`.
- Optional fields only (`CareerBuild.lost`, `CareerState.prime`): no `League.version` bump; old careers start with zero lost and no prime.
- Run `npm test` and `npm run typecheck` before every commit; ship per CLAUDE.md only when the whole plan is done and green.

## Review Focus

- A career player aged 30+ in a save made before this change (no `lost`, no `prime`): must load and age normally, no NaN, no crash.
- Rating already at the floor (`CAREER_FLOOR`) when decline hits: never goes below the floor; ceiling and rating stay equal-or-below.
- Buying prime at 29, or twice, or with under 100 SP, or while retired/building: refused with a clear reason.
- Rebirth (`rebirthInLeague`) and a brand-new career: prime and lost points do not carry over.
- Simmed (not watched) games and watched games give the same prime effect.

---

### Task 1: Decline core

**Files:**
- Create: `src/engine/career/decline.ts`
- Modify: `src/engine/career/types.ts` (`CareerBuild.lost?: Partial<Record<keyof Ratings, number>>`), `src/engine/career/growth.ts`
- Test: `tests/engine/career.decline.test.ts`

**Interfaces:**
- Produces: `DECLINE` (tunables: yearly base by age, athletic multiplier, durability slope), `declineLoss(age: number, k: keyof Ratings, durability: number): number` (whole points this rating loses at the offseason he turns `age`), `applyLoss(l: League, p: Player, k: keyof Ratings, points: number, source: string): void` (lowers `ratings[k]` and `careerBuild.max[k]` by up to `points`, never below `CAREER_FLOOR`, adds to `careerBuild.lost[k]`, pushes a `GrowthEntry` with `source: 'aging'`), `ceilingOf(p: Player, k: keyof Ratings): number` (= `careerBuild.max[k]`).
- Consumes: `CAREER_FLOOR` from `careerOvr.ts`, `RATING_KEYS`.

- [ ] **Step 1: Write failing tests** in `career.decline.test.ts` (use the `active()` helper from `career.growth.test.ts`):
  - `declineLoss` is 0 through age 29 for every key.
  - `declineLoss(34, 'speed', 50) > declineLoss(34, 'closeShot', 50)` (athletic faster).
  - `declineLoss(34, 'closeShot', 80) < declineLoss(34, 'closeShot', 50)` (durability 70+ slows).
  - `applyLoss` drops `ratings[k]` and `careerBuild.max[k]` by the same points, records them in `lost[k]`, and `groupRoom` for that skill does not increase.
  - `applyLoss` never takes a rating below `CAREER_FLOOR`.
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.decline.test.ts`; expect FAIL (module missing).
- [ ] **Step 3: Implement** `decline.ts` as above. Fractional yearly loss is rolled to whole points with the passed-in `Rng` (add an `rng` parameter to the function that rolls, e.g. `rollLoss`), so it is seeded and deterministic. Calibrate `DECLINE` in Task 2's test, not here.
- [ ] **Step 4: Rewrite `ageCareerPlayer`** in `growth.ts` to call `declineLoss` / `applyLoss` for every non-`intangibles` key at age 30+ (replacing the age-32 weighted-point loop); keep `p.pot = p.age >= 30 ? ovrOf(p) : 99`. Update the existing aging tests in `career.growth.test.ts` that assumed "decline begins after 31".
- [ ] **Step 5: Run** `npx vitest run tests/engine/career.decline.test.ts tests/engine/career.growth.test.ts`; expect PASS.
- [ ] **Step 6: Commit** `git commit -m "feat(career): permanent age decline lowers each rating's ceiling"`.

### Task 2: OVR anchored on the pre-decline max, and the 99 to 89 curve

**Files:**
- Modify: `src/engine/career/careerOvr.ts` (`careerOvr`, `progressOf` callers)
- Test: `tests/engine/career.decline.test.ts`, `tests/engine/career.ovrSeam.test.ts`

**Interfaces:**
- Produces: `refMax(b: CareerBuild): Ratings` (= `max[k] + (lost[k] ?? 0)`), used for `start` and `real1` inside `careerOvr` so lost points lower OVR.
- Consumes: `CareerBuild.lost` from Task 1.

- [ ] **Step 1: Write failing tests:**
  - A player at his max build reads 99; after `applyLoss` of 3 points on every rating (max and rating), `ovrOf(p) < 99` (today the rescale would still show 99).
  - Calibration: build a 99-OVR career at age 29 (all ratings = max, `overallDurability` 50), age him through offseasons with `ageCareerPlayer` to 36 with every rating re-trained up to its ceiling each year; `ovrOf` at 36 is between 88 and 90 inclusive, at 30 between 97 and 99.
  - Same run with `overallDurability` 85 ends higher than with 50.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** `refMax` and use it in `careerOvr` (and `progressOf` where it receives `b.max`). Then tune `DECLINE` constants until the calibration test passes.
- [ ] **Step 4: Run** the career tests (`npx vitest run tests/engine/career.*`); expect PASS, including `career.ovrSeam.test.ts`.
- [ ] **Step 5: Commit** `feat(career): OVR reads the pre-decline max; tune decline to 99 to about 89 at 36`.

### Task 3: Ceilings cap training, Badge Store and scouting

**Files:**
- Modify: `src/engine/career/scouting.ts` (only if `scoutedPot` mis-reads post-decline growth)
- Test: `tests/engine/career.training.test.ts`, `tests/engine/career.badgeStore.test.ts`, `tests/engine/career.scouting.test.ts`

- [ ] **Step 1: Write tests:** after decline, `buyTraining` never raises a rating above its lowered ceiling and `canTrain` reports "maxed out" once at the ceiling; a lowered OVR shrinks `badgeBudget(ovrOf(p))` so `badgeOffer` refuses a tier that no longer fits; `scoutedPot` for a player aged 30+ is unchanged in meaning (still `p.pot`).
- [ ] **Step 2: Run**; expect training test to PASS already (ceiling is `max`) and fix only what fails.
- [ ] **Step 3: Fix** any code that reads `careerBuild.max` as the original max where it should read `refMax` (grep `careerBuild.max` and `.max[`): `build.ts` and the Development UI readout are the likely ones.
- [ ] **Step 4: Run** `npm test`; expect PASS.
- [ ] **Step 5: Commit** `test(career): training, badges and scouting respect decline ceilings`.

### Task 4: Prime state and purchase

**Files:**
- Create: `src/engine/career/prime.ts`
- Modify: `src/engine/career/types.ts` (`CareerState.prime?: PrimeState`), `src/worker/gmOps.ts` (op `careerEnterPrime`, add to the career-op list at line 77), `src/engine/career/state.ts` if `emptyCareer` needs nothing (it should not)
- Test: `tests/engine/career.prime.test.ts`

**Interfaces:**
- Produces: `PRIME = { cost: 100, years: 4, minAge: 22, maxAge: 28 }`; `PrimeState = { startSeason: number; endSeason: number; startAge: number; ended?: boolean }`; `canEnterPrime(l: League): { ok: true } | { ok: false; reason: string }`; `enterPrime(l: League): PrimeState` (spends 100 SP, sets `startSeason = l.season`, `endSeason = l.season + 3`); `primeActive(l: League, season?: number): boolean`; `primeYearsPast29(p: Player, prime: PrimeState): number`.
- Consumes: `spOf` from `training.ts`.

- [ ] **Step 1: Write failing tests:** refused at age 21 and 29, with 99 SP, when `status !== 'active'`, and when `prime` already exists (once per career); succeeds at 22 and 28 with 100 SP, debits exactly 100 SP, sets `endSeason = season + 3`; `primeActive` true during the four seasons and false after; `rebirthInLeague` and `createCareerLeague` produce no `prime`.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** `prime.ts`; wire `careerEnterPrime` in `gmOps.ts` the same way as `careerBuyBadge`. Clear `prime` in the rebirth path (`rebirth.ts`) if it copies career state.
- [ ] **Step 4: Run** the new test plus `career.rebirthInLeague.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `feat(career): enter your prime (100 SP, four seasons, once)`.

### Task 5: Prime boost inside the sim

**Files:**
- Modify: `src/engine/sim/moments.ts` (`CareerMods.prime?: number`), `src/engine/events/mods.ts` (`buildMods` sets it for the followed player while `primeActive`), `src/engine/sim/game.ts` (apply it where per-game effective ratings are built, `effectiveRatingsKeyed`, alongside play-style boosts)
- Test: `tests/engine/career.prime.sim.test.ts`

**Interfaces:**
- Consumes: `primeActive` (Task 4). Produces: `CareerMods.prime?: number` (multiplier, about 1.2 at full effect), `PRIME_FX` tunables next to `SHOT` in `sim/game.ts`.

- [ ] **Step 1: Write failing tests:** `simGame` with `mods.career.prime` leaves every stored rating and `ovrOf` unchanged; over a fixed-seed set of full games, a 20 ppg baseline player averages 23.5-26.5 ppg with prime, a 25 ppg baseline averages 28-33, assists and rebounds rise by 0.5-2.5; a role-player (low usage) gains fewer points than the go-to scorer; simmed (`auto`) and watched runs of the same seed match.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** the boost as a usage- and role-scaled lift of his effective ratings and usage share inside `simGame` only (follow how `boostedRatings` and `badgeUsageMult` are applied); tune `PRIME_FX` until Step 1's ranges hold. Check `skillCurve.calibration.test.ts` and `badges.calibration.test.ts` still pass (league means unchanged because only one player gets it).
- [ ] **Step 4: Run** `npm test`; expect PASS.
- [ ] **Step 5: Commit** `feat(sim): prime boost for the followed player`.

### Task 6: Prime exit hit and prime end

**Files:**
- Modify: `src/engine/career/growth.ts`, `src/engine/career/decline.ts`
- Test: `tests/engine/career.prime.exit.test.ts`

**Interfaces:**
- Produces: `exitHit(years: number, k: keyof Ratings, durability: number): number` (2 points per year, times the athletic multiplier, softened like `declineLoss`). `ageCareerPlayer` applies it once when `l.season >= prime.endSeason` and `prime.ended` is not set, then sets `prime.ended = true`.
- Consumes: `primeYearsPast29` (Task 4), `applyLoss` (Task 1).

- [ ] **Step 1: Write failing tests:** prime entered at 28 (ages 28-31) pays `exitHit` for 2 years (4 points per rating before athletic weighting and durability) in the offseason after it ends, once only; prime entered at 22 (ages 22-25) has zero exit hit; durability 85 lowers the hit versus 50; ratings never fall below `CAREER_FLOOR`; running the offseason twice does not apply the hit twice.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** as above. Own call, mark in the doc: "athletic take most" means athletic keys use the same multiplier as normal decline.
- [ ] **Step 4: Run** `npm test`; expect PASS.
- [ ] **Step 5: Commit** `feat(career): late prime exit hit`.

### Task 7: UI, Development screen

**Files:**
- Modify: `src/ui/screens/career/Development.tsx`, `src/ui/store.ts` (action wrapper `careerEnterPrime`, marked `{ career: true }`), `src/ui/screens/career/careerUi.ts` if labels live there
- Test: `tests/ui/careerPrime.test.tsx` (props-only `*View`, per the repo pattern)

- [ ] **Step 1: Write failing tests:** the view shows a Prime card at age 22-28 with "100 SP" and a disabled button under 100 SP; shows "Prime until season N" while active and "Prime ended" afterward; the skill rows show the ceiling and "lost to age: N" for any rating with `lost`; the card is hidden once used.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** the card and ceiling readout (`refMax` and `lost` come from the player's `careerBuild`).
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`; expect PASS.
- [ ] **Step 5: Commit** `feat(ui): prime card and age ceilings on Development`.

### Task 8: Decline report at 80, 85, 90, 99, and ship

**Files:**
- Create: `tests/engine/career.decline.report.test.ts` (writes `docs/superpowers/specs/2026-12-10-prime-decline-report.md`; guarded by an env flag so it does not run in normal `npm test`, e.g. `REPORT=1`)

- [ ] **Step 1:** For starting OVRs 80, 85, 90, 99 (ratings scaled between `CAREER_FLOOR` and max so `ovrOf` hits the target) and three plans (no prime, prime at 24, prime at 28), re-train to ceiling each year, age 22 to 40, and record OVR by age; sim a season at ages 26, 30, 33, 36, 37 for ppg/rpg/apg and count MVP-ladder finishes.
- [ ] **Step 2:** Run `REPORT=1 npx vitest run tests/engine/career.decline.report.test.ts`; expect the report file written; read it and check a 99 no longer wins MVP at 37 and the 99 line is about 89 at 36.
- [ ] **Step 3:** Add a "Career: prime and decline" bullet to `CLAUDE.md` project notes, run `npm test` and `npm run typecheck`, commit, then follow CLAUDE.md shipping (push branch, merge to `main`, check the Deploy workflow is green).
- [ ] **Step 4:** Report the table to the owner.

---

**Self-review:** every spec section maps to a task (decline 1-3, prime 4-5, exit hit 6, UI 7, sim and ship 8); `refMax`, `lost`, `applyLoss`, `primeActive`, `exitHit` are named the same wherever used; open spec items (once per career, old careers start clean) are encoded in Task 4 and the Global Constraints.
