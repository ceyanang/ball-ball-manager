# MyCareer situation prompts — design

Date: 2026-12-01 · Builds on: `2026-11-27-mycareer-design.md`, `2026-11-28-play-styles-design.md`

## Intent and the why
Today MyCareer has one in-game prompt, "The ball finds you": shoot, attack the rim, or pass to one of two teammates, each tagged green/yellow/red. Because only shot quality differs between options, the best colour always wins and the game collapses to "spam the 3 and the layup". The owner wants his **build (position, archetype, play style) and ratings to decide what he gets asked and what works**, so a stat line feels earned. A center should live in the paint, a point guard on the perimeter, a Power player should see dunks and post-ups, and the defender in front of him should matter.

## Goals
- A **catalog of basketball situations** (top of the key, wing, drive lane/isolation, paint, post-up, fast break, pick-and-roll, kick-out/spot-up), mostly offensive.
- **Which situations he sees depends on his position, archetype and play style.**
- Each situation offers **different options with different risks**: shots (three, midrange, layup, dunk, standing dunk, hook/fade) and non-shots (slash, drive, pass).
- **Every offensive option that passes leads to a teammate menu** showing each teammate's coverage.
- **Look reads his matchup:** the colour/risk factors in the player most likely guarding him, plus his ratings.
- Failures can be more than a miss: stolen pass, stripped on a drive, blocked, charge.

## Non-goals
- No full possession simulation, positions on a court, or movement (rejected: approach C).
- No defensive prompts in this slice (the request was "especially on offense"; defence is a possible follow-up).
- No numbers in the UI. Colour/word descriptors only, as today.
- No change to sim results for AI players or non-career leagues.
- No double-team mechanic yet (the "double-teamed" label is reserved for later; see Left to the builder).

## Anti-goals (a failure even if it technically works)
- One option is still always best (spam persists).
- A center is asked about threes as often as a guard, or vice versa.
- Prompts get so frequent or so long that watching a game becomes a chore.
- Replays or reloads give a different outcome than the first time.

## Constraints
- Engine stays pure TS: no React/DOM/`Math.random`; use `Rng`. Moment triggers and the **situation roll are hash-derived** from (game seed, possession, attempt) with a new salt, never the main `Rng` (same pattern as `momentTriggers`).
- Answers are locked in and the game re-simmed with the same seed (`MomentPause` / `CareerMods.answers`). Resolution must be **fully determined by seed + answers**.
- `PendingGame.answers` is persisted in saves: existing answer kinds (`shoot`, `drive`, `pass`) must keep working. New kinds are additive. Bump `League.version` plus a migration only if a persisted shape changes.
- Ratings are never edited; the effect is only through `simGame` (like habits and boosts). Stored OVR/archetype/trade value never see any of it.
- Career OVR rule stands: read his OVR through `ovrOf`, never `computeOvr`.
- Colour descriptors keep `LOOK_CUTOFF` semantics (monotonic in make probability).
- Frequency stays around 3–6 prompts a game (`DEFAULT_MOMENT_RATE`); tune the rate, not the catalog size.

## Approaches considered
- **A. Situation catalog (chosen).** Data-driven situations with weights per position/archetype/style and per-option resolvers reading real ratings and a matchup defender. Fixes the root cause (options with different risk) and fits the existing events-catalog style.
- **B. Keep one prompt, add a situation label and more shot types.** Smallest change, but options remain colour-ranked shots, so the best colour still wins. Does not solve the stated problem.
- **C. Full possession simulation with court positions.** Most realistic but a sim rewrite that would shift results for every game. Out of scope.

The owner chose **A**.

## Design

### Situations (`engine/sim/situations.ts`, plain data)
Each situation has: `id`, display name, a short scene line, a base weight, **weights by position and by play style**, and an option list. Initial catalog: `keyTop`, `wing`, `isolation` (drive lane), `paint`, `postUp`, `fastBreak`, `pickAndRoll`, `kickOut` (catch-and-shoot).

Weighting is multiplicative: base × position × archetype tendency × play-style habit. Intended feel (builder tunes numbers):
- **PG/SG/SF:** `keyTop`, `wing`, `pickAndRoll`, `isolation`, `kickOut` dominate. Guards almost never get `postUp`.
- **PF/C:** `paint`, `postUp`, `kickOut`-from-the-block dominate; a stretch big keeps some `keyTop`.
- **Power style:** extra `paint`/`postUp` and dunk options. **Offense:** extra shooting/iso. **Smart:** extra `pickAndRoll`/`kickOut` reads. **All-Around:** even. **Defensive:** fewer prompts' worth of offence, more `fastBreak`/put-back style plays (proposal).
- Archetype comes from `archetypeFor` / `ArchetypeTendencies` (shot-zone and usage tendencies); do not hard-code archetype names.

### Options
Examples (not exhaustive):
- `keyTop`: pull-up three, midrange, slash to the rim, **Pass ▸**
- `paint`: standing dunk, layup, post hook, **Kick out ▸**
- `postUp`: hook, fade, drop-step layup, **Pass out ▸**
- `fastBreak`: dunk, layup, pull-up three, **Pass ▸**

Options a build cannot reasonably do are **hidden, not greyed** (a 40-rated dunker with no vertical is not offered a windmill). Ratings thresholds are builder-tuned; at least two real options always remain.

### Matchup: "who is guarding him"
Defence is currently a team-wide average. Add `primaryDefender(shooter)` used **only for his prompts**: the opposing on-court player at the same position slot (fallback: best positional fit). His `perimeterDefense`/`interiorDefense`/`speed`/`steal`/`blk` etc. feed the option look as a **blend** of primary defender and team defence (starting guess 60/40, builder tunes). Team defence still drives the actual sim for everyone else.

### Per-option resolvers
- **Shots:** `shotProb` (existing) with the blended contest, so a lockdown defender turns "wide open" into "contested". Make/miss/foul/block flow through the existing shot path.
- **Slash/drive:** contest of his `speedWithBall`/`ballHandle`/`agility` vs the defender's `perimeterDefense`/`speed`. Beyond make/miss it can end in a **strip (turnover)**, **charge**, or **drawn foul**.
- **Pass:** completion vs steal uses `passAccuracy`/`passIQ`/`passVision` vs the defender's `passPerception`/`steal`. A failed pass is a **deflection/steal turnover**. A completed pass becomes that teammate's shot in his best zone (existing behaviour), with assist credit as today.
- Auto-simmed games keep using the best-looking option so unwatched games stay quick.

### Pass menu (every offensive prompt)
The prompt carries the open teammates (up to four) with a **coverage label** per teammate (Wide open / Open / Guarded / Tightly guarded) from that teammate's shot look against his own matchup, and a **pass-risk colour** from the passing-lane contest. In the UI, **Pass ▸** opens the teammate list; picking one sends the existing `{ kind: 'pass', to }`. No second pause is needed because all menu data is in the one prompt.

### Types and data flow
- `MomentPrompt` gains `situation: { id, name, scene }` and each `MomentOption` gains optional `group` (shot / move / pass) and, for passes, `target` and `coverage`. `MomentAnswer` keeps `shoot | pass | drive` and gains zone-specific shot kinds (additive), e.g. `{ kind: 'shoot'; zone?: ShotZone }`.
- `MomentPlay`/`momentOutcome` learn the new endings (steal, strip, charge) and read the matching `tov`/`stl` log events; call text is added per ending.
- `Moment.tsx`/`MomentCard`: scene header, grouped options, pass sub-menu. `WatchGame` already pauses at the right log position; the preview that is "exact up to the prompt" must stay exact.

### Testing
- Determinism: same seed + answers gives identical box score and log; reload re-asks the same prompt.
- Distribution (many seeds): centers see `paint`/`postUp` far more than `keyTop`; guards the reverse; Power style skews to dunk/post.
- Anti-spam: for each archetype, no single option's colour is best in more than a stated share of prompts (guard against the "always three").
- Matchup: swapping in a lockdown defender lowers looks; a weak defender raises them.
- Pass menu lists every on-court teammate, never him; a weak passer's pass risk is worse than an elite passer's.
- Failure endings (steal, strip, charge) can occur and log correctly.
- Existing scan test (no `computeOvr` outside the sim), `npm test`, `npm run typecheck`.

## Left to the builder
- Exact weight tables, rating thresholds for hiding options, the 60/40 blend, pass/strip/charge probabilities, and rate retuning.
- Wording of scene lines and outcome calls.
- Whether the spec lives in one new file or splits resolvers out.
- Whether a "double-teamed" coverage state (a hash-rolled help-defence flag for hot stars) is worth adding; leave it out unless it falls out cheaply.

## Calls I made (flag any you disagree with)
1. Failed passes/drives can end in turnovers.
2. Hide impossible options instead of greying them out.
3. Matchup = same-position slot with a team-defence blend, only for his prompts.
4. Pass menu data comes in the one prompt; the sub-menu is UI-only.
5. Keep colour-only descriptors and the current prompt frequency.
6. Defensive-style players get fewer offensive prompts' worth of spotlight rather than defensive prompts (defence is out of scope).
