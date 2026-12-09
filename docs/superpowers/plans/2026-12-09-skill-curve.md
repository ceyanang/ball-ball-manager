# Skill Curve, Versatility and Defense-Aware Awards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make an 80 in any skill feel solid and a 99 a modest edge (threes stay elite), reward all-around players, and let defense count for MVP / All-League / career score.

**Architecture:** One seam: `effectiveRatingsKeyed` in `sim/game.ts` already builds per-game ratings (stored + style boost) that every shot/defense/pass/rebound formula reads through `R(id)`. A new pure module `sim/skillCurve.ts` compresses those ratings above a knee and adds a small versatility bonus there, so no formula needs editing. Stored ratings, OVR and the save format are untouched. Awards are formula-only changes in `stories/awards.ts`.

**Tech Stack:** TypeScript, Vitest (`npm test`, `npm run typecheck`).

**Spec:** `docs/superpowers/specs/2026-12-09-skill-curve-design.md`

## Global Constraints

- Engine is pure TS: no React/DOM/`Math.random` (use `Rng`); story randomness uses `storyRng`.
- Stored ratings, OVR, archetype detection, trade value and contracts never see curve or bonus (same rule as play-style boosts); they exist only inside `simGame`.
- No save-shape change, no migration; do not change `BUILD_BUDGET` (it would force `rebudgetBuild`).
- Keep league averages (3P% ~36%, scoring, FG%) near the pre-change baseline recorded in Task 1.
- Never loosen or skip a test to get green: recalibrate constants instead. Re-record the golden hash (`tests/engine/golden.test.ts`) only once, after Task 4's calibration, with a comment saying why.
- Shot selection must keep using position (`SHOT.threePos`), play style (`applyHabits`) and archetype `zoneMult`.
- Ship per CLAUDE.md: `npm test` + `npm run typecheck` green, push the branch, merge to `main`, check the Pages deploy run is green.

## Review Focus

- A rating at or below the knee is returned unchanged (low/mid players unaffected); the curve is monotonic and continuous at the knee and at 99. (Task 2)
- `simGame` never mutates stored `player.ratings` (curve/bonus applied to copies). (Task 2)
- Old-save `BoxLine`s have no `dfga/dfgm`; the award defense term must not produce NaN. (Task 7)
- Fewer qualified candidates than award slots (small/short seasons) must not crash `teamsOfFive`/`computeAwards`. (Task 7)
- Event/rival `GameMods` and MyCareer moments still apply (curve is applied before mods, never twice); `npm test` career/events suites stay green. (Task 4)

---

### Task 1: Baseline harness

**Files:**
- Create: `tests/engine/leagueStats.ts` (helper), `tests/engine/skillCurve.calibration.test.ts`

**Interfaces:**
- Produces: `leagueStats(seed: number, games: number): { ppg: number; fgPct: number; tpPct: number; tpaPerTeamGame: number }` — sims `games` seeded games between rotating team pairs of `createLeague({seed,...})` and averages team box totals.

- [ ] **Step 1:** Implement `leagueStats` in `tests/engine/leagueStats.ts` (same pairing pattern as `golden.test.ts`).
- [ ] **Step 2:** Run it once on the unmodified engine (a throwaway `console.log` in the calibration test) with seeds 1–3 × 300 games; write the measured means into `BASELINE` constants in the new test file.
- [ ] **Step 3:** Write `it('league means stay near baseline')` asserting each of `ppg`, `fgPct`, `tpPct`, `tpaPerTeamGame` is within ±2% (ppg, tpa) / ±0.6 points (percentages) of `BASELINE`. Run: `npx vitest run tests/engine/skillCurve.calibration.test.ts` → PASS.
- [ ] **Step 4:** Commit `test: record league baseline for skill-curve calibration`.

### Task 2: `skillCurve` module

**Files:**
- Create: `src/engine/sim/skillCurve.ts`; Test: `tests/engine/skillCurve.test.ts`

**Interfaces:**
- Produces:
  - `CURVE = { knee: 80, slope: 0.5, keySlope: { threePointShot: 0.7 } as Partial<Record<keyof Ratings, number>>, skip: ['intangibles','stamina','overallDurability'] as (keyof Ratings)[] }`
  - `curveRating(v: number, slope?: number): number` — `v <= knee ? v : knee + (v - knee) * slope`
  - `curveRatings(r: Ratings): Ratings` — new object, per-key slope, `skip` keys copied.

- [ ] **Step 1:** Tests: `curveRating(80)=80`, `curveRating(60)=60`, `curveRating(99)=89.5`, `curveRating(99,0.7)=93.3`; strictly increasing across 40..99; `curveRatings` leaves `intangibles/stamina/overallDurability` equal, returns a new object, and does not mutate its input.
- [ ] **Step 2:** Run → FAIL (module missing).
- [ ] **Step 3:** Implement the module (pure, no Rng).
- [ ] **Step 4:** Run `npx vitest run tests/engine/skillCurve.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(sim): skill curve module`.

### Task 3: Versatility bonus

**Files:**
- Modify: `src/engine/sim/skillCurve.ts`; Test: `tests/engine/skillCurve.test.ts`

**Interfaces:**
- Consumes: `computePillars(r: Ratings, pos: Position): PillarScores` from `player/ratings`.
- Produces: `VERSA = { from: 78, minPillars: 3, per: 0.8, cap: 2.5 }` and `versatilityBonus(r: Ratings, pos: Position): number` — `min(cap, max(0, pillarsAtOrAbove(from) - minPillars + 1) * per)`; `0` below `minPillars`.

- [ ] **Step 1:** Tests: a player with two pillars ≥78 gets 0; three gets 0.8; six gets the cap (2.5); bonus never exceeds `VERSA.cap`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(sim): versatility bonus`.

### Task 4: Wire into the sim and recalibrate

**Files:**
- Modify: `src/engine/sim/game.ts` (`effectiveRatingsKeyed` ~l.453, `buildProf` ~l.325, `K`/`SHOT` constants); Test: `tests/engine/skillCurve.calibration.test.ts`, `tests/engine/game.test.ts`

**Interfaces:**
- Consumes: `curveRatings`, `versatilityBonus`.
- Produces: `simRatings(p: Player, boosted: Ratings): Ratings` in `skillCurve.ts` = curve `boosted`, then add `versatilityBonus(p.ratings, p.pos)` to every non-skipped key (cap 99). `effectiveRatingsKeyed` stores `simRatings(p, boostedRatings(...))` (still memoised per player); `scoringOf` is called with `curveRatings(p.ratings)` in `buildProf` so usage uses the curved composite.

- [ ] **Step 1:** Add tests to the calibration file: (a) a custom player with `threePointShot` 99 shoots at least 3.5 points better 3P% than the same player at 80 over ≥150 games at forced equal volume window; the 80 is within 3 points of league `tpPct`; (b) an all-around player (80 across the six pillars) outscores/out-impacts (points + assists + stl + blk per game) a copy whose total rating points are moved into a single 99 skill. Also add to `game.test.ts`: after `simGame`, `players[x].ratings` deep-equals its pre-game copy.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement the seam and `scoringOf` call.
- [ ] **Step 4:** Recalibrate until Task 1's baseline test and the new tests pass: adjust `K.threeBase/threeK/threeVol`, `K.rimBase/midBase/shooterK/defK`, `SHOT.vol` only (measure with `leagueStats`, change one constant at a time).
- [ ] **Step 5:** Run `npx vitest run` (full). Fix other calibration tests (e.g. `badges.calibration.test.ts`) by retuning constants; re-record the golden hash once, updating the comment.
- [ ] **Step 6:** Commit `feat(sim): apply skill curve and versatility to in-game ratings`.

### Task 5: Shot selection keeps position and style; mid game stronger

**Files:**
- Modify: `src/engine/sim/game.ts` (`SHOT.midComfort`, `SHOT.midLean`, `SHOT.threeLean`); Test: `tests/engine/shotSelection.test.ts`

- [ ] **Step 1:** Tests (80+ seeded games each, same helper as the existing center test): (a) a SF with mid 88, three 68, layup 70 takes more mids than threes; (b) identical ratings at `PG` vs `C` — the C takes fewer threes; (c) identical ratings with `playStyle: 'power'` vs `'offense'` — power takes fewer threes and more post/close shots; (d) the existing center tests still pass.
- [ ] **Step 2:** Run → see which fail. **Step 3:** Tune `midLean/threeLean/midComfort` so the mid scorer is not pulled into threes by his rating; do not touch `threePos`, `applyHabits` or archetype `zoneMult`.
- [ ] **Step 4:** Re-run Task 1's baseline test; retune `SHOT.vol` if needed. **Step 5:** Commit `feat(sim): mid-range scorers keep their shot mix`.

### Task 6: OVR weights and archetype tendencies

**Files:**
- Modify: `src/engine/player/ratings.ts` (`POSITION_WEIGHTS` PG/SG/SF, `SF_WING_WEIGHTS`), `src/engine/player/archetype.ts` (`BASE_TENDENCIES`); Test: `tests/engine/archetype.test.ts`, `tests/engine/ratings36.test.ts`

- [ ] **Step 1:** Tests: every weight table still sums to 100.0; league mean OVR (new league, seed 1, all players) within ±0.5 of its pre-change value (record it in the test); `Perimeter Lockdown`, `Wing Stopper`, `3&D Wing`, `Rim Protector`, `2-Way Superstar` have `stealMult`/`blockMult` each higher than today and `Floor General`, `Point Forward`, `Playmaking Big` have higher `assistShareDelta`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Move ~1–1.5 weight points from `threePointShot` to `perimeterDefense/steal/helpDefenseIQ/passVision` in the guard/wing tables (sum stays 100); raise the listed tendencies by about +0.05 to +0.08. **Step 4:** Run `npx vitest run tests/engine` → fix OVR-sensitive tests by checking the data, not by loosening.
- [ ] **Step 5:** Re-run Task 1's baseline; retune if the test fails. Commit `feat: defense and playmaking weigh more in OVR and archetypes`.

### Task 7: Defense-aware awards

**Files:**
- Modify: `src/engine/stories/awards.ts` (`mvpScore`, `dpoyScore`, `computeAwards`, `awardPoints`); Test: `tests/engine/stories.test.ts`

**Interfaces:**
- Produces: `defenseValue(c: Cand): number` (per-game stl/blk/dreb plus defender ratings plus contested-FG when `dfga` exists, `0` contribution from `dfga` when absent); `valueScore(c: Cand): number = offense (gsPg × avail) + defenseValue × weight + pct × 8` used for MVP, All-League and ROY; `dpoyScore` weight on `defenseValue` raised; `awardPoints`: DPOY 2→3, All-Defense 0.5→1.5.

- [ ] **Step 1:** Tests with hand-built `Cand`s/leagues: (a) equal offense, better defender wins MVP; (b) a lopsided pure scorer with a clearly worse defense loses All-League 1st-team to an all-around peer of near-equal offense; (c) candidates with no `dfga` produce finite scores; (d) fewer than 5 qualified players does not throw.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement and set the weight so (a)/(b) pass while a clear offensive superstar still wins MVP (add that as test (e)).
- [ ] **Step 4:** Simulate 10 seasons in a throwaway test, print Hall of Fame inductions per decade; if inductees move more than ±1 per decade from before, adjust `HOF_SCORE` and note it in the commit. Run `npx vitest run tests/engine/stories.test.ts tests/engine/storyFixes.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(stories): defense counts for MVP, All-League and career score`.

### Task 8: MyCareer builds diversify

**Files:**
- Modify: `src/engine/career/build.ts` (`DEFS` `add` profiles only); Test: `tests/engine/career.build.test.ts`

- [ ] **Step 1:** Print every template's max `threePointShot` (throwaway). Add test: fewer than half the templates (`BUILD_TEMPLATES`) have `threePointShot ≥ 95`, and `two-way-wing`, `rim-protector`, `floor-general`, `point-forward` each have a defense or playmaking key ≥ 90 plus no single key above 99 cost shortfall (`isValidBuild` still true, `buildCost` ≤ `BUILD_BUDGET`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Rebalance `add` weights (leave `BUILD_BUDGET` alone) so non-shooter templates spread points across 3+ pillars; keep `fit` unchanged. **Step 4:** `npx vitest run tests/engine/career.build.test.ts tests/engine/career.create.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(career): templates spread build points`.

### Task 9: Validate, document, ship

**Files:**
- Modify: `CLAUDE.md` (project basics: skill curve, versatility, defense-aware awards)

- [ ] **Step 1:** Throwaway test (not committed): sim 5 seasons from `createLeague`; print MVP / All-League 1st team / DPOY winners with archetype and top ratings. Check mixed builds (not only max-three shooters) appear and a 99-three player is among top shooters; report the table to the owner.
- [ ] **Step 2:** `npm test` and `npm run typecheck` → both green.
- [ ] **Step 3:** Add concise CLAUDE.md bullets; commit `docs: skill curve, versatility, defense-aware awards`.
- [ ] **Step 4:** Push the branch, merge into `main`, `git push origin main`; confirm the "Deploy to GitHub Pages" run is green via `gh api repos/ceyanang/ball-ball-manager/actions/runs?per_page=1`.
