# Skill curve, versatility and defense-aware awards — design

## Intent
An 80 in a stat should feel solid; a 99 should mark what a player is *known for*, not be the only way to matter. Today a 99 three is the best use of any build point (every MyCareer build maxes it) and MVP / All-League are decided almost purely by offensive box score, so shooters win everything. We want Scottie Barnes / LeBron-style players (80s across many skills) to be real stars, mid-range scorers (DeRozan, KD) to score without leaning on threes, a Curry-like 99 three to stay genuinely elite, and defense to count for awards.

## Goals
- 80 rating ≈ clearly good starter-level contributor in that skill; 99 is a modest-to-clear edge, not 2x.
- All-around builds (many 78+ skills) are competitive with one-skill specialists for team value, usage and awards.
- A 99 three-point shooter is still among the league's best shooters (high % on high volume).
- Non-three scorers take shots from their best zone (mid, rim, post) instead of drifting to threes.
- MVP, All-League and DPOY/All-Defense weigh defense alongside offense; defense moves career/HoF score more.
- MyCareer builds diversify (no automatic 99 three).

## Non-goals / anti-goals
- Not making 99 worthless; not a flat "everyone is equal" league.
- No change to save shape (no migration needed); no rating edits to stored players.
- Must not shift league-average scoring/3P% (~36%) beyond calibration noise.

## Approaches considered
1. **Diminishing returns curve** on every skill in the sim formulas (chosen).
2. Targeted retune of three-point constants + archetype boosts only (rejected: next-best skill becomes the new must-max).
3. **Versatility bonus** on top (chosen, small and capped).
Chosen with the owner: 1 + 3, plus archetype/award changes.

## Design (the how; thresholds are starting points for the builder to calibrate)
- **`skillCurve(r)`** (new, in `sim/`): full value up to a knee (~80), reduced slope above (~0.5). Applied to ratings read by `shotProb`, steal/block/contest, pass/handle, rebound lookups, usage weights. Per-skill slope table: three-point gets the gentlest compression so a 99 three keeps a real edge (elite), while a lower `threeK`/`threeVol` stops 80–90 threes from being the default.
- **Shot selection:** zone weights for threes stop scaling with the three rating alone; add a mid-range lean like the existing `insideOut`, so a player whose mid/post/rim clearly beats his three shoots those more (DeRozan/KD profile).
- **Versatility bonus:** count of the six pillars (`computePillars`) at ≥78; bonus applies inside `simGame` only (like `boostedRatings`/badges — stored ratings and OVR never see it), starts at 3+ pillars, capped small, never beating a true specialist's peak.
- **OVR weights:** trim `threePointShot` weight for guards/wings and renormalise each table to 100; raise defense/playmaking where undervalued.
- **Archetypes:** raise defensive/playmaking tendencies (`stealMult`, `blockMult`, `assistShareDelta`, usage for two-way/all-around roles) so those builds pay off.
- **Awards (`stories/awards.ts`):** `mvpScore` and the All-League score gain a defense term (rating-based plus steals/blocks/contested-FG via `dfga/dfgm`); DPOY weight up; `awardPoints` raises DPOY and All-Defense value (HoF threshold re-checked).
- **MyCareer:** re-check build templates and `BUILD_BUDGET` so max-three is no longer dominant.

## Validation
Simulate several seasons: league PPG/3P%/FG% near today's; compare MVP / All-League winners by build type (specialist vs all-around vs mid-range scorer vs defender); a 99-three player still top-tier; `npm test` and `npm run typecheck` green (update `badges.calibration.test.ts` and other calibration tests as needed).

## Left to the builder
Exact knee/slope/bonus numbers, which call sites take the curve, award formula weights, new test coverage.
