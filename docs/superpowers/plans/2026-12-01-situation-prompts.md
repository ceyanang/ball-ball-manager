# Situation Prompts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace MyCareer's single "ball finds you" prompt with build-dependent basketball situations whose options carry different risks, a teammate pass menu with coverage, and a matchup-aware look.

**Architecture:** A pure data catalog (`sim/situations.ts`) plus pure odds helpers (`sim/situationPlay.ts`) feed the existing moment block in `simGame`; the situation is rolled by hash (never the main `Rng`), options are built per situation, and answers resolve through existing shot/turnover paths plus two new failure endings (strip, stolen pass). UI stays one dialog with a UI-only pass sub-menu.

**Tech Stack:** TypeScript, React, Vitest (`npm test`, `npm run typecheck`).

**Spec:** `docs/superpowers/specs/2026-12-01-situation-prompts-design.md`

## Global Constraints
- Engine code is pure TS: no React/DOM/`Math.random`; situation roll and trigger are hash-derived (new salt), never the main `Rng`.
- Resolution is fully determined by seed + answers; reload re-asks the same prompt (`PendingGame.answers`).
- Existing answers `{kind:'shoot'}`, `{kind:'drive'}`, `{kind:'pass', to}` must keep working; new fields are additive; no `League.version` bump unless a persisted shape breaks.
- Colour/word descriptors only, never numbers; monotonic with `LOOK_CUTOFF` (green 0.58, yellow 0.46).
- Ratings never edited; effects only inside `simGame`. Read his OVR via `ovrOf`, never `computeOvr`.
- Frequency stays about 3–6 prompts a game (`DEFAULT_MOMENT_RATE` 0.3); at least two options per prompt.
- Non-career games and AI players: results unchanged (existing `career.moments` tests keep passing).

## Review Focus
- Center/low-handle build: slash/drive never offered when his ball-handling is too poor; prompt still has ≥2 options.
- Pass menu with injured/short rotation: never lists him, never lists a player not on court.
- Old save with pending answers (`{kind:'shoot'}` without `zone`) replays without throwing.
- Auto-simmed game (`auto: true`) never pauses and does not always pick the same option across archetypes.
- Overtime / clutch / rivalry flags still reach the prompt; steal ends the possession exactly once.

---

### Task 1: Situation catalog and roll

**Files:**
- Create: `src/engine/sim/situations.ts`
- Test: `tests/engine/career.situations.test.ts`

**Interfaces:**
- Produces:
  - `type SituationId = 'keyTop' | 'wing' | 'isolation' | 'paint' | 'postUp' | 'fastBreak' | 'pickAndRoll' | 'kickOut'`
  - `interface OptionDef { id: string; label: string; group: 'shot' | 'move' | 'pass'; zone?: ShotZone; needs?: (r: Ratings) => boolean }`
  - `interface Situation { id: SituationId; name: string; scene: string; options: OptionDef[] }`
  - `const SITUATIONS: Record<SituationId, Situation>`
  - `situationWeights(pos: Position, t: ArchetypeTendencies, style: PlayStyle): Record<SituationId, number>`
  - `rollSituation(seed: number, possNo: number, attempt: number, w: Record<SituationId, number>): SituationId` (hash, separate salt from `momentTriggers`)
  - `optionsFor(id: SituationId, r: Ratings): OptionDef[]` (hides options whose `needs` fails; always keeps the pass option and ≥1 other)

- [ ] **Step 1: Write failing tests** — `rollSituation` is deterministic and always returns a key with weight > 0; over 4000 seeds, a `C` with Power style rolls `paint`+`postUp` more than `keyTop`+`wing`, and a `PG` with Offense style the reverse (assert share > 0.55 each); `PG` weight of `postUp` is ≤ 0.05 of total; Power style raises `paint`+`postUp` share vs All-Around for the same `PF`; `optionsFor('paint', lowHandleRatings)` has no `slash` and length ≥ 2; every situation's list contains a `group: 'pass'` option.
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.situations.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** the catalog with the eight situations and option lists from the spec (`keyTop`: pull-up three, midrange, slash, pass; `paint`: stand dunk, layup, post, kick out; `postUp`: post, layup, pass out; `fastBreak`: dunk, layup, three, pass; the rest in the same spirit). Weights are multiplicative: base × position table × tendency (`zoneMult` three/mid vs standDunk/post/close, `handlerMult`) × style habit (Power → paint/postUp, Offense → keyTop/wing/isolation, Smart → pickAndRoll/kickOut, All-Around even, Defensive → fastBreak). Hash with `Math.imul` like `momentTriggers`.
- [ ] **Step 4: Run** the test file — expect PASS.
- [ ] **Step 5: Commit** — `feat: situation catalog and weighted hash roll`.

### Task 2: Matchup and failure odds

**Files:**
- Create: `src/engine/sim/situationPlay.ts`
- Test: `tests/engine/career.situationPlay.test.ts`

**Interfaces:**
- Consumes: `Look`, `lookFor`, `LOOK_CUTOFF` from `sim/moments.ts`; `Ratings`.
- Produces:
  - `const MATCHUP_BLEND = 0.6`
  - `blendDefense(primary: number, team: number): number` — `MATCHUP_BLEND*primary + (1-MATCHUP_BLEND)*team`
  - `stripChance(handler: Ratings, defender: Ratings): number` and `chargeChance(handler: Ratings, defender: Ratings): number` (both clamped 0.01–0.35)
  - `stealChance(passer: Ratings, defender: Ratings): number` (clamped 0.01–0.35; uses `passAccuracy`/`passIQ`/`passVision` vs `steal`/`passPerception`)
  - `type Coverage = 'Wide open' | 'Open' | 'Guarded' | 'Tightly guarded'`
  - `coverageFor(p: number): Coverage` (≥ green cut → Wide open, ≥ yellow → Open, ≥ yellow−0.08 → Guarded, else Tightly guarded)
  - `passRisk(steal: number): Look` (≤0.06 green, ≤0.12 yellow, else red)

- [ ] **Step 1: Write failing tests** — `blendDefense(80, 40)` = 64; `stealChance` is higher for a worse passer vs the same defender and higher vs a better defender; `stripChance` rises as `ballHandle` falls; `coverageFor` is monotonic across `[0.2,0.46,0.58,0.8]` in the order Tightly guarded → Guarded/Open → Wide open and matches `lookFor` at the cut-offs; all chances stay within clamps for ratings 1 and 99.
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.situationPlay.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** the functions as linear pivot-based formulas (pivot 70, per-point weights near the existing `tovBase` scale in `game.ts`), exported constants for tuning.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** — `feat: matchup blend, failure odds, coverage labels`.

### Task 3: Prompt and answer types

**Files:**
- Modify: `src/engine/sim/moments.ts` (types, `MomentPlay`), `src/engine/career/types.ts:6` (`MomentAnswer`)
- Test: `tests/engine/career.moments.test.ts`

**Interfaces:**
- Produces:
  - `MomentAnswer`: `{ kind: 'shoot'; zone?: ShotZone } | { kind: 'pass'; to: string } | { kind: 'drive' }`
  - `MomentPrompt` gains `situation: { id: SituationId; name: string; scene: string }`
  - `MomentOption` gains `group: 'shot' | 'move' | 'pass'`, optional `target?: string` (teammate id), `coverage?: Coverage`, `risk?: Look` (pass lane)
  - `MomentPlay.kind` gains the ending field `ending?: 'strip' | 'steal' | 'charge'`

- [ ] **Step 1: Write failing test** — in `career.moments.test.ts`, `playOut` with an old-style answer `{ kind: 'shoot' }` (no `zone`) completes without throwing and returns a result (existing helpers).
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.moments.test.ts` — expect the new test to FAIL on type/`situation` access; fix the types.
- [ ] **Step 3: Implement** the type changes only; make `typecheck` pass by giving the existing option builder in `game.ts` placeholder `group` values (replaced in Task 4).
- [ ] **Step 4: Run** `npm run typecheck && npx vitest run tests/engine/career.moments.test.ts` — expect PASS.
- [ ] **Step 5: Commit** — `feat: situation fields on moment types`.

### Task 4: Wire situations into `simGame`

**Files:**
- Modify: `src/engine/sim/game.ts` (moment block ~lines 750–800; `prof` build ~330–372 to expose the shooter's tendencies/style)
- Test: `tests/engine/career.moments.test.ts`, `tests/engine/career.situations.sim.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3 exports.
- Produces: prompts whose `options` come from the rolled situation; no new public API.

- [ ] **Step 1: Write failing tests** (using the existing `playOut`/`sim` helpers):
  - every prompt has `situation.id`, ≥2 options, ≥1 `group: 'pass'` option whose `target` ids are on his team, exclude him, and carry a `coverage`;
  - same seed + same answers → identical box score and prompt list (determinism), and a reload with only the first N answers re-asks the same prompt N+1;
  - with a Power-style C as the star vs a PG, across 12 games the C's prompts have `paint`/`postUp` share > 0.5 and the PG's `keyTop`/`wing`/`pickAndRoll`/`isolation` share > 0.5;
  - swapping the opposing slot-matched defender for a 95-defense player (clone team data) lowers the `look` of the star's three or never raises it; a 30-defense player never lowers it;
  - forcing `{kind:'pass', to}` many times with a 30-passing star yields ≥1 turnover with a `stl` event for the defender and exactly one possession end; a 95-passing star yields fewer;
  - forcing `{kind:'drive'}` with a low-ballHandle star yields ≥1 strip (`tov` then `stl`) across 30 games;
  - `auto: true` never throws `MomentPause`, and across archetypes the chosen answer kinds are not all `shoot` with zone `three`.
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.situations.sim.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** in the moment block: `rollSituation` with `situationWeights(pos, tendencies, style)`; `defender = d[o.indexOf(shooter)]`; shot looks use `shotProb` with the contest term using `blendDefense(primaryD, teamD)` via a moments-only override (do not change `shotProb` results for AI shooters); build options via `optionsFor`; `shoot` with `zone` overrides `zone`; `drive` rolls `stripChance`/`chargeChance` with a dedicated hash-free `rng.chance` draw (order fixed, same count every re-sim); `pass` rolls `stealChance` first and on a steal records `box.tov`, emits `tov` then `stl`, and `return`s from the possession; pass menu lists up to four teammates with `coverageFor(shotProb(...))` and `passRisk`. Keep `cm.marks`/`cm.plays` writes; set `plays[idx].ending`.
- [ ] **Step 4: Run** `npm test` — expect PASS (including all existing `career.*` tests).
- [ ] **Step 5: Commit** — `feat: situation-driven moments with matchup and failure endings`.

### Task 5: Outcome calls for new endings

**Files:**
- Modify: `src/engine/sim/moments.ts` (`momentOutcome`)
- Test: `tests/engine/career.momentOutcome.test.ts`

**Interfaces:**
- Consumes: `MomentPlay.ending`, log events `tov`/`stl`.
- Produces: `momentOutcome` returns `{ text, good: false, endAt }` for strip/steal/charge.

- [ ] **Step 1: Write failing tests** — a log `[tov, stl]` after the mark with `ending: 'steal'` yields text containing the stealer's name and "picked off", `good: false`, `endAt` = the `stl` index; `ending: 'strip'` yields "stripped"; `ending: 'charge'` yields "charge"; existing make/miss/block cases unchanged.
- [ ] **Step 2: Run** the file — expect FAIL.
- [ ] **Step 3: Implement** the three branches ahead of the `first.k !== 'fg'` guard (which currently returns null for non-shot first events).
- [ ] **Step 4: Run** `npx vitest run tests/engine/career.momentOutcome.test.ts` and `career.play.test.ts` — expect PASS (also covers the good-moment counter in `advance.ts:66`).
- [ ] **Step 5: Commit** — `feat: outcome calls for strip, steal, charge`.

### Task 6: UI — scene, grouped options, pass menu

**Files:**
- Modify: `src/ui/screens/career/Moment.tsx`; `src/ui/watch/WatchGame.tsx:354` (feed label)
- Create: `src/ui/screens/career/momentMenu.ts` (pure helpers)
- Test: `tests/ui/momentMenu.test.ts`

**Interfaces:**
- Produces: `splitOptions(options: MomentOption[]): { main: MomentOption[]; passes: MomentOption[] }` (non-pass options in given order; pass options for the sub-menu); `passLabel(o: MomentOption): string` (`"Name — Coverage"`).

- [ ] **Step 1: Write failing tests** — `splitOptions` puts `group: 'pass'` options in `passes`, keeps the rest in order; `passLabel` renders the teammate and coverage.
- [ ] **Step 2: Run** `npx vitest run tests/ui/momentMenu.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** helpers, then `MomentCard`: scene header (`situation.name` + scene), main options as today (look colour dot), a single **Pass ▸** button when `passes.length` that swaps the list for teammates (coverage label + lane-risk colour) with a Back button; selecting calls `onAnswer(option.answer, label)`. Feed label reads e.g. `🎯 You: Pass to Smith`.
- [ ] **Step 4: Run** `npm run typecheck && npm test`; then run `npm run dev` and play one career game in the browser: confirm the dialog, the pass sub-menu and Back, and that Watch mode shows the same card.
- [ ] **Step 5: Commit** — `feat: situation card with pass sub-menu`.

### Task 7: Tuning, docs and ship

**Files:**
- Modify: `src/engine/sim/situations.ts`/`situationPlay.ts` (constants only), `CLAUDE.md` (MyCareer bullet)
- Test: `tests/engine/career.situations.sim.test.ts`

- [ ] **Step 1: Write failing anti-spam test** — over 20 auto games per archetype set (PG, SG, SF, PF, C, one per style), no single option id exceeds 60% of picked answers and average prompts per game is between 2 and 8.
- [ ] **Step 2: Run** — expect FAIL or borderline; tune weights/blend/clamps (constants only) until PASS and the earlier distribution tests still pass.
- [ ] **Step 3: Update `CLAUDE.md`** MyCareer bullet: situations live in `sim/situations.ts` + `sim/situationPlay.ts`, hash-rolled, matchup defender is slot-matched and moment-only.
- [ ] **Step 4: Verify** `npm test && npm run typecheck && npm run build` all green.
- [ ] **Step 5: Ship per `CLAUDE.md`** — commit, push the working branch, fast-forward into `main`, `git push origin main`, confirm the "Deploy to GitHub Pages" run is green, and tell the owner.
