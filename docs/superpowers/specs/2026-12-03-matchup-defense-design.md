# Matchup defense — design

## Why
MyCareer made it obvious: a 90 defender and a 60 defender barely change what happens to the man they guard,
because every shot is contested by one team-average number. The same is true in GM leagues. The owner wants
individual defense to matter in results **and** be visible (an oFG% stat next to STL/BLK).

## Goals
- Each defender guards a man: same position first, then similar height (basketball logic).
- Bigs own the paint: drives are contested mostly by the defense's best rim protector.
- Height matters in the post / close range: the taller defender gets an edge.
- Help defense IQ lends some of a defender's defense to teammates next to him (adjacent position or similar height),
  so a weak defender beside a smart helper gets covered and two weak ones together get exposed.
- MyCareer moment prompts use the same matchups as the sim (one truth).
- oFG% (FG% of the shots a player contested) in the box score, player page season table, and MyCareer stat grids.
- League scoring/shooting averages stay inside the existing balance tests.

## Non-goals (now)
- **Approach B (later):** switches on screens, doubling stars, rotations as play-by-play events, matchups that change
  within a lineup. Kept for a follow-up on top of this layer.
- No new ratings, no save-shape migration (the new box fields are optional).

## Approaches considered
- **A. Matchup layer on the current shot model (picked).** Assign matchups per lineup pair; each shot's contest
  becomes mostly the contesting defender (+ help), with a smaller team share. Cheap, keeps the sim's structure.
- B. Full possession defense (switches/doubles/rotations). Most realistic, big rewrite, hard to balance — later.
- C. Just weight the shooter's slot defender more (like MyCareer's 60/40). Quick but no height or help logic.

## Design
- **Role slots:** a lineup's PG..C slot per player, the same way out-of-position costs read it (starters' set order
  while all five starters are on; otherwise sorted by natural position). `courtSlots` in `sim/rotation.ts`.
- **Assignment** (`sim/matchups.ts`, pure): best of the 120 one-to-one pairings minimising
  `|slot gap| + 0.6 × max(0, |height gap| − 2in)`. Normal lineups stay position-on-position; a 7-inch mismatch flips.
  Cached per (offense lineup, defense lineup).
- **Help:** a defender's neighbours are teammates one slot away or within 2 inches. Help to a defender =
  mean over neighbours of `w × max(0, neighbour rating − his)` + `(helpIQ − 70) × 0.1`, `w` growing with help IQ.
- **Contest per zone** (all ratings are the live ones: fatigue, out-of-position, quarter form, clutch, mods):
  - three / mid: perimeter D of the shooter's man (+ help) blended with the team mean.
  - layup / driving dunk: interior part = his man and the rim anchor (best interior defender), weighted toward the
    anchor; perimeter part = his man staying in front.
  - standing dunk / close / post: his man's interior D plus a height edge (per inch, capped), plus help.
  - Team share stays (so one stopper can't make a team a fortress).
- **Who contested** (for oFG%): his man, except drives where the rim anchor gets it if his interior D beats the man's.
  No `Rng` is consumed for any of this.
- **Box:** `BoxLine.dfga?/dfgm?` (optional), summed into season lines; shown as oFG%.
- Re-record the golden hash; keep `game.test.ts` balance bands green.

## As built (tuning)
- `DEF.matchup` 0.75 of each contest is the man (+ help), stretched ×1.3 away from the team's level (`DEF.spread`);
  drives hand 60% of the man's interior contest to the rim anchor; height edge 1.5/in in the post (cap 10),
  0.75/in on drives, 0.4/in on jumpers (cap 3).
- `DEF.perCenter` 3.5 takes back the average help so league scoring matches the old model
  (600-game check: 107.2 pts, 44.8% FG, 35.5% 3P vs 107.1 / 44.6% / 35.5% before).
- `K.starUsage` 0.45 → 0.52: a max scorer is now guarded by a real guard, not a team mean with slow bigs in it, which cost him ~1.5 ppg; this keeps him a 27+ go-to star.
- Effect: a 99 vs 40 defender on one starter moves his man's FG% about 5 points (was about 1 under team averages).
- oFG% shows in the box score (made-attempted), player page season table, roster pop-up, and the MyCareer game card.
  The live Watch sheet does not show it (the play log carries no contest data).
