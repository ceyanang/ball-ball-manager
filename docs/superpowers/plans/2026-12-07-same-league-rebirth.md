# Same-League Karma Rebirth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Karma rebirth keeps the save: a retired MyCareer's next rookie is built into the same league during the pre-draft offseason and is drafted in that year's real draft.

**Architecture:** Engine gets `rebirthAllowed`/`rebirthInLeague` (rebirth.ts) that archive the old career into `League.pastCareers` and put a fresh `draftNight` career in place; `resolveCareerDraft` gains a real-draft path that splices him into `l.draft.order`. UI reuses the existing `simUntil('playoffsEnd')` worker command to fast-forward a mid-season retirement, and the Builder/Ending/Saves screens route through the loaded save instead of a new league.

**Tech Stack:** React + TypeScript + Vite, Vitest, Zustand-style store (`src/ui/store.ts`), web worker sims (`src/worker`).

**Spec:** `docs/superpowers/specs/2026-12-07-same-league-rebirth-design.md`

## Global Constraints

- Rebirth only when `l.career.status === 'retired'`, `l.phase === 'offseason'` and `l.offseason.step` is `awards`, `recap` or `lottery`.
- Karma is computed in the engine from the retired career's peak (`karmaStartOvr(finishedCareerPeak(l))`), never trusted from route state.
- The old player stays `retired`, keeps his history/HoF; his career record is archived in `League.pastCareers`.
- Real draft integrity: every `l.draft.order` slot gets exactly one player; no team gains or loses a pick.
- Save format `League.version` 19 → 20, migration adds `pastCareers: []`.
- Engine stays pure TS, randomness only from the passed `Rng`/`storyRng`.
- A brand-new (non-rebirth) MyCareer keeps today's flow: `createCareerLeague` + old `resolveCareerDraft` path (no real draft).

## Review Focus

- Rebirth tried after the draft started (step `draft`/`resign`/…) or mid-season → `GmError`, league unchanged.
- CPU teams picking before his slot must never take him (he is only added to `prospects` at his own pick).
- His slot's team at `ROSTER_MAX` → it releases its worst player (as today) and he is signed, not dropped by `finishDraft`'s rights cleanup.
- Reloading mid-flow (after Builder, before "Watch the draft") still lands on Draft Night (App redirect on `draftNight`) and the offseason driver pauses rather than drafting without him.
- A v19 save with a retired career migrates to v20 with `pastCareers: []` and its Saves 🔁 still works.

---

### Task 1: `pastCareers` + save v20

**Files:**
- Modify: `src/engine/types.ts` (League: `version: 20`, `pastCareers: PastCareer[]`), `src/engine/career/types.ts` (add `PastCareer`), `src/engine/league/create.ts:177`, `src/save/migrate.ts` (v19 → v20 step + post-step default)
- Test: `tests/save/pastCareersMigration.test.ts`

**Interfaces:**
- Produces: `interface PastCareer { playerId: string; ending: { id: string; title: string; lines: string[] } | null; log: { season: number; text: string }[]; summary: CareerSummary }` (CareerSummary from `career/endings.ts`).

- [ ] Step 1: test — a v19 raw league (from `createLeague`, with `version: 19` and no `pastCareers`) through `migrateLeague` gives `version === 20` and `pastCareers` `[]`; `createLeague(...)` has `version === 20`, `pastCareers` `[]`.
- [ ] Step 2: run `npx vitest run tests/save/pastCareersMigration.test.ts` → FAIL.
- [ ] Step 3: implement; also default `pastCareers` to `[]` after the version chain when not an array. Fix any test asserting `version` 19 (`grep -rn "19" tests | grep -i version`).
- [ ] Step 4: `npm test && npm run typecheck` → PASS.
- [ ] Step 5: commit `feat: pastCareers on League, save v20`.

### Task 2: `rebirthAllowed` / `rebirthInLeague`

**Files:**
- Modify: `src/engine/career/create.ts` (extract `makeCareerPlayer(l: League, rng: Rng, b: CareerBuildInput): Player` used by `createCareerLeague`, same output for same seed), `src/engine/career/rebirth.ts`
- Test: `tests/engine/career.rebirthInLeague.test.ts`

**Interfaces:**
- Produces: `rebirthAllowed(l: League): boolean`; `rebirthInLeague(l: League, b: Omit<CareerBuildInput, 'karmaOvr'>): Player` (throws `GmError` when not allowed). It pushes `{ playerId, ending, log, summary: buildSummary(l) }` onto `l.pastCareers`, builds the player with `karmaOvr = karmaStartOvr(peak)`, age 19, `teamId: null`, `ratingHistory: [{ season: l.season, ovr }]`, the player's seed stream from `storyRng(l, 977)` (not `l.rng`), adds him to `l.players` but NOT to `l.draft.prospects`, and sets `l.career = { ...emptyCareer(p.id, build), status: 'draftNight' }`.

Test fixture: a career league helper that drafts (existing flow), forces `answerRetirement(l, 'force')`, then `simUntil(l, 'playoffsEnd')` to reach the offseason (`step === 'awards'`).

- [ ] Step 1: tests — (a) mid-season retired → `rebirthAllowed` false, `rebirthInLeague` throws; (b) at offseason `awards` → allowed; after rebirth: old player `retired`, still in `l.players`, `pastCareers.length === 1` with his `playerId` and ending title; new `l.career.status === 'draftNight'`, new player `careerOvr === karmaStartOvr(peak)`, `teamId === null`, not in `l.draft.prospects`; same league `seed`/`teams` ids; (c) after `advanceOffseason` to step `draft` → not allowed; (d) `createCareerLeague` output for seed 7 unchanged after the extraction (compare player ratings snapshot from before refactor: `expect(me(make(t)).ratings).toEqual(...)` taken by running once before the change).
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: `npm test && npm run typecheck` → PASS.
- [ ] Step 5: commit `feat: rebirth into the same league`.

### Task 3: Draft night inside the real draft

**Files:**
- Modify: `src/engine/gm/draft.ts` (export `draftUntilPick(l: League, pick: number): void` — CPU picks while `currentSlot(l).pick < pick`), `src/engine/career/draftNight.ts`, `src/engine/career/offseason.ts`
- Test: `tests/engine/career.realDraft.test.ts`

**Interfaces:**
- Consumes: `rebirthInLeague` (Task 2).
- Produces: `resolveCareerDraft(l, rng)` unchanged signature/return. Real-draft path when `l.phase === 'offseason' && l.draft && l.offseason`: advance steps `awards`/`recap` → `lottery` with `advanceOffseason`, set `os.step = 'draft'`; target slot from today's stock math clamped to `1..l.draft.order.length`; interest scoring uses `l.draft.order[slot-1].teamId`; `draftUntilPick(l, slot)`; push his id into `l.draft.prospects`, `makePick(l, p.id)`; then sign him like today (roster-max release, jersey, rookie-scale contract from that `DraftSlot`, `delete l.draftRights[p.id]`, `userTeamId`, rotation auto, `status = 'active'`, `ROOKIE_CAMP_SP`, career log). The rest of the draft is left for the `draft` step (`finishDraft`). Old path (no offseason draft) unchanged.
- `careerAdvanceOffseason`: return `{ status: 'paused' }` when `next.career?.status === 'draftNight'`.

- [ ] Step 1: tests (fixture from Task 2 + answer 3 prompts) — after resolve: `l.offseason.step === 'draft'`; his slot in `l.draft.order` has `playerId === p.id` and `teamId === p.teamId`; every earlier slot filled, every later slot empty; `p.contract` set, `l.draftRights[p.id]` undefined; `l.userTeamId === p.teamId`; then `careerAdvanceOffseason` to `newSeason`: all 60 slots filled with distinct ids, he is still on his team; with a full roster at his slot's team, the team stays ≤ `ROSTER_MAX`; `careerAdvanceOffseason` on a `draftNight` league returns `paused` and does not touch `l.draft.order`.
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: `npm test && npm run typecheck` → PASS (existing `career.draftNight.test.ts` still passes untouched).
- [ ] Step 5: commit `feat: reborn rookie is drafted in the league's real draft`.

### Task 4: UI flow

**Files:**
- Modify: `src/ui/store.ts` (actions `rebirth(build): boolean` via `act(..., { career: true })` calling `rebirthInLeague`; `simToOffseason(): Promise<void>` via the existing `runSim(league, { type: 'simUntil', target: 'playoffsEnd' })` save path), `src/ui/screens/career/Ending.tsx`, `src/ui/screens/career/Builder.tsx`, `src/ui/screens/Saves.tsx`, `src/ui/screens/career/DraftNight.tsx`, a `PastCareers` panel in `src/ui/screens/career/Ending.tsx`'s sibling (render on the career home via RoleHub's parent screen)
- Test: typecheck + Playwright smoke in scratchpad

Behaviour:
- Ending: if `league.phase !== 'offseason'` show "Sim to the offseason" (calls `simToOffseason`); if `rebirthAllowed` show 🔁 Rebirth → `/career/build` with `RebirthState`; if offseason but past the draft, show "Rebirth closes at the draft" text.
- Builder in rebirth mode (route state present and `rebirthAllowed(league)`): hide seed/league name, show karma from the engine, submit calls `rebirth(...)` then navigates `/career/draft`.
- Saves 🔁: `await load(id)` then navigate `/career/ending` (Ending handles mid-season vs offseason).
- Past careers panel: one line per `pastCareers` entry — name (link to `/player/:id`), ending title, peak OVR, seasons.

- [ ] Step 1: implement.
- [ ] Step 2: `npm run typecheck && npm test` → PASS.
- [ ] Step 3: Playwright smoke (`npm run dev`): new career → force-retire → Sim to the offseason → Rebirth → Builder → Draft Night → Watch the draft → career home shows Past careers. No console errors.
- [ ] Step 4: commit `feat: same-league rebirth UI`.

### Task 5: Docs + ship

- [ ] Update `CLAUDE.md` MyCareer bullet (`rebirth.ts` now rebirths in the same league pre-draft, `pastCareers`, version 20).
- [ ] `npm test && npm run typecheck`, commit, push branch, merge to `main`, push, check "Deploy to GitHub Pages" is green.
