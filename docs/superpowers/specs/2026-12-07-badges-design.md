# Badges — design

Status: draft for owner review (2026-12-07).

## Intent

2K-style badges, but **earned from results**. Two players with the same OVR should play differently because
of what each has proven he's good at. A 76 OVR bench sniper with a Gold three-point badge should shoot better
in his role than an 80 OVR generalist. Badges tell the "what he's known for" story that OVR can't. For
new players that story comes from their college reputation, and after that it comes from what they actually do
in the league.

## Goals

- A catalog of about 40 badges in the style of 2K, in four groups (Finishing, Shooting, Playmaking,
  Defense/Rebounding). Each badge has four tiers: Bronze, Silver, Gold and Hall of Fame (HoF).
- **Badge points:** Bronze costs 1, Silver 2, Gold 4, HoF 8. Strength scales the same way: a HoF badge is
  8× a Bronze within its own situation. Each player has a budget that grows with OVR. The player page shows
  points used / budget.
- Results decide which badges a player holds (per-minute and per-attempt quality, plus consistency), never
  raw volume. Position and play style tilt the odds.
- Badges are judged on the same schedule as OVR progress: lightly during the season (strict), and fully in
  the offseason.
- **Badges never get worse.** No downgrades, no removals.
- Badges show everywhere a player is scouted: player page, rosters, free agency, trades, draft prospects.
- Shot-zone splits on stat pages, from the same new per-season tally.

## Non-goals

- Location badges finer than the sim's 7 shot zones (no "Corner Specialist", no deep-range badges).
- Equipping or swapping badges, or badge loadouts.
- MyCareer badge progression of his own (earning via SP, a Development-screen badge shop). That's a later
  slice; see "MyCareer" below for what happens now.
- Badges as a big contract driver.

## Anti-goals (a failure even if it works)

- Badges handed out for volume: a guy with lots of assists because he played every minute of 82 games.
- Bench specialists locked out because they don't play starter minutes.
- League scoring or efficiency drifting away from today's levels once badges are on.
- Badges leaking into stored ratings, OVR, archetype detection or progression.
- Badge randomness shifting game results (the main `Rng` stream must not move).

## Constraints from the codebase

- The engine is pure TS in `src/engine/`, with no `Math.random`. Seeded randomness uses a hash or a
  dedicated stream (like `storyRng` / play-style `rawSeed`), never extra draws on the league `Rng`.
- Today the sim knows each shot's `ShotZone` (`layup | driveDunk | standDunk | close | post | mid | three`), its
  contest (`contestFor`, with `by` defender), whether it was assisted (passer on the make), and `clutch`
  (Q4 last stint within 8, or OT) — but `BoxLine` keeps none of that. Badges need a new record.
- In-sim boosts already have a home: `effectiveRatings` (play-style boosts, built once per game) and
  `GameMods`. Badge effects follow play styles: they exist only inside `simGame`.
- In-season progress runs every `PROGRESS_EVERY = 10` days (`season/advance.ts` → `progressTick`). The
  offseason growth runs in `player/progress.ts` / `gm/offseason`.
- The save is `League` version **18** (CLAUDE.md still says 17 and is out of date). This work bumps it to 19, with a
  migration in `src/save/migrate.ts`.
- Value and contracts: `gm/value.ts` `playerValue`, `career/scouting.ts`. MyCareer reads OVR only via `ovrOf`.

## Approaches considered

- **A. Shot-zone splits in every box score.** Most detail, but every stored game grows, so saves balloon over
  many seasons.
- **B. Existing box stats + ratings.** No new tracking, but mid-range, post, dunk, catch-and-shoot and clutch
  badges would fall back to ratings, which defeats "earned from results".
- **C. A separate per-player, per-season badge tally fed by the sim (chosen, owner's pick),** with shot-zone splits
  on stat pages built on top of it. Box scores stay the same size, the tally holds only what badges and splits
  need, and saves barely grow.

## Design

### 1. Data

```ts
type BadgeTier = 1 | 2 | 3 | 4               // Bronze, Silver, Gold, HoF; cost = 2^(tier-1) = 1/2/4/8
type BadgeId = 'deadeye' | 'catchShoot' | …  // catalog below
interface PlayerBadges {
  held: Partial<Record<BadgeId, BadgeTier>>
  /** Per badge: season + day it was earned at its current tier (for "new badge" story items / UI). */
  since?: Partial<Record<BadgeId, { season: number; day: number }>>
}
Player.badges?: PlayerBadges                 // absent on retired / not-yet-seeded

interface BadgeTally {                       // one per player per season (regular + playoffs separate, like StatLine)
  season: number; playoffs: boolean; playerId: string
  zone: Record<ShotZone, { fga: number; fgm: number; ast: number /* assisted makes */; tight: number; tightM: number }>
  clutchFga: number; clutchFgm: number
  andOnes: number; drivesStripped: number; passesPicked: number
  potAst: number                             // passes that led to a shot (made or missed)
  dfga, dfgm by zone group (rim / mid / three)   // as the contesting defender
  // consistency: per-game sums and sums of squares of the stats badges judge (game score, 3P made, …)
  games: number; gsSum: number; gsSq: number; tpmSq: number; …
}
League.badgeTally: Record<string /* `${season}:${playoffs}:${playerId}` */, BadgeTally>
```

The builder decides the exact field list. The rule: **only what a badge or a stat-page split reads**. Tallies
are kept for every season (they're small), so career shot-zone splits work. The sim fills tallies with no
`Rng` use.

### 2. Badge points budget

- Budget = f(OVR). It's a curve, not a line: roughly 60 OVR → 4, 70 → 8, 80 → 16, 90 → 28, 99 → 40. The builder
  tunes it to the targets below.
- **At most 8 badges per player** (the count of badges, not points).
- Badges never get worse, so a player whose OVR drops can end up over budget. He keeps everything, but can't
  earn or upgrade until he's back under.
- MyCareer's OVR seam: the budget reads `ovrOf(p)`, never `computeOvr`.

**League shape targets** (tune the budget and thresholds to these):
- A typical starter: about 4–6 badges, mostly Bronze and Silver, maybe one Gold.
- Stars: 1–3 Golds. HoF is rare: roughly the top 3% of players hold any HoF badge.
- Specialists: a low-OVR role player can hold a Gold (rarely a HoF) in his one specialty, even though his
  budget is small.
- The AI and seeding **prefer concentration**: one HoF is generally preferred over eight Bronzes, so given
  the same evidence, deepen a proven specialty before spreading out.

### 3. Earning from results

For each badge, a **score** from that season's tally + box lines, measured as a rate (per 36 minutes, per
attempt or per possession) and expressed as a **percentile against the league**. Every badge also needs a
**minimum sample** before it can count. The sample bar is about having enough evidence, not rewarding volume, and it's set low enough that a bench
shooter playing 15–18 minutes a night clears it for his specialty (the JJ Redick / Seth Curry case).

**Minutes are part of every judgment (owner, 2026-12-07):** every counting stat is normalized by minutes played
(per 36 / per possession on the floor), and minutes set how much the evidence counts. More minutes give a
surer read, so the high tiers need more minutes behind them, while a low-minute player can still earn the
lower tiers of his specialty. Minutes never add to the score itself: playing more doesn't make a player better
at anything.

- **Consistency** counts: a player's game-to-game spread (from the per-game sums of squares) lowers the
  score of streaky players. A hot month alone shouldn't earn a Gold.
- **Position and play style** add a small tilt (a prior), never enough alone to earn a badge. For example,
  Smart guards lean playmaking, Power bigs lean finishing, and Defensive wings lean Clamps/Interceptor.
- **Thresholds per tier**: score percentiles map to Bronze / Silver / Gold / HoF. The higher tiers need a
  bigger sample as well as a higher score.

**When badges are judged:**
- **In-season** (every `PROGRESS_EVERY` days, next to `progressTick`): **strict**. A badge can be earned or
  upgraded only when the score clears the target tier by a clear margin **and** the sample is
  large. At most one tier per badge per check, and at most one in-season upgrade per player per check.
- **Offseason** (with the yearly growth): the full judgment of the past season (regular season, plus
  playoffs at a small weight). More generous margins. Up to one tier per badge per offseason.
- New badges and upgrades must fit the budget. When several qualify, spend points by **evidence strength
  × concentration preference** (upgrade a proven specialty before adding a new Bronze).
- No downgrades, ever.

Judging is deterministic from the tallies. Any tie-breaking uses a hash of player id + season + day, never the
league `Rng`.

### 4. Seeding (no results yet)

Used for a new league, generated players (FA fill, expansion), draft prospects (rolled when the class is made, so the
draft board can show them as the "college reputation"), and the v19 migration.

- Budget from OVR, as above.
- Candidate badges are weighted by the ratings the badge maps to, position and play style, then spent with
  the concentration preference. A player whose ratings stand out in one area should get a deeper badge there.
- Seeded from a hash of the player id (the same family as `rawSeed`), so a reload can't change it.
- The migration for existing saves: seed every active player from ratings. If the current season already has box
  lines, nudge with the box-level stats available (3P%, FT%, ast/36, reb/36, stl/36, blk/36). The shot-zone tally
  starts empty at the migration.

### 5. In the sim

- Badges are read once per game into a per-player effect table (alongside `effectiveRatings`), and apply only
  inside `simGame`. **They never edit stored ratings.**
- Each badge applies only in its own situation (zone, assisted or not, clutch, contested, on defense vs a zone,
  rebound chance, steal on a pass, and so on). Strength = tier cost × the badge's unit effect, so Gold = 4× Bronze
  in that situation.
- **Calibration**: badges add offense and defense, so re-tune the sim constants (like `DEF.perCenter` / `intCenter`
  did) so league average points, FG%, 3P% and pace match today's numbers within the existing test
  tolerances. There must be a test that sims a season with badges on vs. today's baselines.
- The MyCareer moment prompts read the same shot odds, so his badges, and his defender's badges, show up in the
  pass/shot "look" labels with no extra work.

### 6. Value and contracts

- `playerValue` gets a **small** bump from the points held. The builder sizes it so the full 40-point budget
  is worth about +2 OVR in value. OVR stays the main driver. Asking salary follows the value, as it does today.
- Trade/FA UI shows badges so the GM can shop for a specialist.

### 7. UI

- **Player page:** a Badges section with an icon chip per badge in the tier color (bronze / silver / gold /
  HoF purple), the badge name, and a tooltip/tap explaining what it does and what earned it ("Top 10% in contested 3P%,
  3rd straight season"). A "Badge points 14 / 18" line. A small "NEW" mark for badges earned this season.
- **Roster / FA / trade / draft lists:** up to 3 top badges as small chips (highest tier first).
- **Stat pages:** shot-zone splits from the tallies (FGM/FGA/FG% per zone, % assisted, clutch FG%), per season
  and for the career, on the player page stats tab and in team stats.
- **Badge catalog screen** (from the player page): every badge, what it does, what earns it, tiers.
- **Stories:** earning a Gold or HoF in-season or in the offseason feeds the existing news/social hooks
  (`stories/hooks.ts`, using `storyRng`).

### 8. MyCareer (until his own badge slice)

The followed player's badges follow the **same results rules** as everyone else (his budget reads Career OVR via
`ovrOf`). He has no badge shop yet. This is the builder's call for now, so he isn't the one player with none;
the later MyCareer slice replaces it with SP-based earning.

## Badge catalog (starting list; names follow 2K's style)

The results column says what the percentile score is built from. Leans list the position / play style tilt.

### Finishing (10)
| Badge | In the sim | Earned by | Leans |
|---|---|---|---|
| Acrobat | contested layups | layup FG% when tightly contested | guards/wings, Offense |
| Posterizer | contested driving dunks | driveDunk FG% contested + and-ones | wings/forwards, Power |
| Rise Up | standing dunks | standDunk FG% | bigs, Power |
| Pro Touch | close shots | close FG% | all |
| Fearless Finisher | rim make chance through contact, more and-ones | and-ones per rim FGA | Power |
| Giant Slayer | rim shots vs a taller defender | rim FG% vs taller contesting defender | guards |
| Dream Shake | post shots | post FG% | bigs |
| Bully | drive success vs weaker defenders | rim FG% + low strip rate on drives | Power |
| Slithery | fewer strips/charges on drives | drives stripped per drive | guards, Smart |
| Masher | short-range finishes for bigs | layup+close FG% for PF/C | bigs |

### Shooting (10)
| Badge | In the sim | Earned by | Leans |
|---|---|---|---|
| Deadeye | contested threes | tightly contested 3P% | shooters, Offense |
| Catch & Shoot | assisted threes | assisted 3P% | wings |
| Agent 3 | unassisted threes | unassisted 3P% | guards, Offense |
| Mid-Range Maestro | mid-range | mid FG% | wings |
| Space Creator | unassisted mid-range | unassisted mid FG% | guards |
| Green Machine | hot streak: boost after a make | 3P%+mid% consistency (low game-to-game spread) | Offense |
| Clutch Shooter | clutch shots | clutch FG% | all |
| Blinders | shots with a help defender nearby | FG% when help is credited on the contest | all |
| Volume Shooter | slower fatigue penalty on jumpers | jumper FG% late in his stints | starters |
| Free Throw Ace | FT% | FT% (min FTA) | all |

### Playmaking (9)
| Badge | In the sim | Earned by | Leans |
|---|---|---|---|
| Dimer | teammate's make chance off his pass | teammates' FG% on his assists/potential assists | PG, Smart |
| Needle Threader | fewer passes picked off | passes picked per pass | Smart |
| Floor General | small offense boost to teammates on the floor | on-court team offense vs off-court | PG, Smart |
| Ankle Breaker | better looks on isolations/drives | unassisted FG% on drives | guards |
| Quick First Step | drive success rate | rim FGA share + FG% on drives | guards/wings |
| Break Starter | fast-break chances after his defensive rebound/outlet | fast-break points started | bigs/PG |
| Handles for Days | less fatigue on ball-handling | usage held up late in stints | guards |
| Unpluckable | fewer steals on his dribble | tov per touch | guards |
| Post Playmaker | passes out of the post | ast from post touches | bigs, Smart |

### Defense / Rebounding (11)
| Badge | In the sim | Earned by | Leans |
|---|---|---|---|
| Clamps | perimeter contest (his man) | oFG% on 3+mid as contesting defender | wings, Defensive |
| Interceptor | pass steals | stl per opponent pass (stl/36 proxy) | guards, Defensive |
| Pick Pocket | on-ball steals | stl on ball handlers | guards |
| Rim Protector | rim contest + block chance | oFG% at rim as contesting defender + blk/36 | bigs, Defensive |
| Anchor | team rim deterrence (help) | team rim oFG% with him on court | bigs, Defensive |
| Post Lockdown | post defense | oFG% on post shots | bigs |
| Challenger | contest on jumpers when not his man (help) | help-credited oFG% | wings |
| Off-Ball Pest | small contest boost via help IQ | defensive stops per possession | Defensive |
| Boxout Beast | opponent oreb chance down | team dreb% with him on court | bigs |
| Rebound Chaser | his reb chance up | reb/36 vs position | bigs, Power |
| Work Horse | defensive energy holds up late | defense stats late in stints vs early | Defensive |

40 badges. The builder may rename, merge or drop entries where the sim can't see the situation (for example, if
"help defender nearby" isn't exposed). Mark each such change in the plan.

## Left to the builder

- The exact budget curve, the percentile thresholds per tier, the sample minimums and the unit effect per
  badge, all tuned to the league shape targets and the calibration test.
- The exact `BadgeTally` fields.
- Icons (emoji or simple SVG) and the tier colors within the app's theme.
- How playoffs weigh in (a small weight is the starting call).

## Testing

- Unit: budget curve, seeding determinism (same id → same badges), no downgrades, the 8-badge cap, an over-budget
  player keeps his badges, in-season strictness < offseason.
- Bench sniper: a synthetic 16-mpg shooter with elite 3P% earns a shooting badge; a 36-mpg average shooter with
  more makes doesn't.
- Volume guard: high total assists at an average rate earns no playmaking badge.
- Calibration: a full simmed season's league averages stay within tolerance of the pre-badge baseline.
- Determinism: game results with badges are reproducible from the seed, and the main `Rng` draw count per game is
  unchanged by badge judging.
- Migration v18→19 on a fixture save.
