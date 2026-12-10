# MyCareer Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give a MyCareer player an Agent: loyalty, trade requests (his own and teammates'), a scouting report of suitors with team labels and reasons.

**Architecture:** A new pure-TS module `src/engine/career/agent.ts` (state + rules) and `agentTeams.ts` (labels, suitor reasons) hang off an optional `CareerState.agent`. They reuse `fairTrade`/`contractOffers` in `contracts.ts`, trust (`trust.ts`), `fanOf`, and `productionRank`. A weekly hook beside `rollSuddenMove` resolves requests; moves are worker ops marked `{ career: true }`; a new `/career/agent` screen drives them.

**Tech Stack:** TypeScript, Vitest, React, Vite (existing).

**Spec:** `docs/superpowers/specs/2026-12-09-mycareer-agent-design.md`

## Global Constraints

- Engine is pure TS: no React/DOM/`Math.random`; randomness only via `storyRng(l, salt)` (never the league `Rng`); deterministic for the save.
- Agent state never edits ratings and never changes sim results; it only moves players/contracts through existing paths (`executeTrade`, `acceptOffer`).
- GM-altering UI moves go through `useStore().move(..., { career: true })` (ops live in `src/worker/gmOps.ts`, listed in `GM_OPS`).
- Trades must clear existing value bars (`fairTrade`, `AI_AI_MARGIN`); only a **star's formal request** may relax the bar, in steps, until one package exists.
- Moves only while `tradesOpen(l)`; one open request at a time; a cooldown after every request.
- `CareerState.agent` is optional; missing = default (same precedent as `trust`, `sp`). **No `League.version` bump** (deviation from the spec's "bump + migration": an optional field read through `agentOf(l)` needs none; the save round-trip test in Task 1 covers it).
- Ship per `CLAUDE.md`: `npm test` + `npm run typecheck` green, push, merge to `main`, check the deploy workflow.

## Review Focus

- A loyal star over the cap must still get a re-sign offer (cap exception), not an empty list. (Task 3)
- Trading away / releasing / retiring the followed player while a request or loyalty is open must clear that state (no stale `loyal.teamId`). (Tasks 3, 5)
- A star's request when no CPU team can afford him by value must still end in a real trade offer, not a stuck request. (Task 5)
- Requests made after the deadline, mid-offseason pick, or while `offers`/`alert`/`tradeOffers` are pending are refused with a message, not queued. (Task 5)
- Teammate request for a player no longer on his team (traded/cut meanwhile) resolves as "denied" without throwing. (Task 6)

---

## File Structure

- Create `src/engine/career/agentTeams.ts` — `teamLabel`, `suitorReason` (pure).
- Create `src/engine/career/agent.ts` — state helpers, loyalty, scouting, requests, weekly resolve, offers.
- Modify `src/engine/career/types.ts` — `AgentState`, `Suitor`, `AgentTradeOffer`, `CareerOffer` gains optional `label`/`reason`; `CareerState.agent?`.
- Modify `src/engine/career/contracts.ts` — `contractOffers` uses labels/reasons/loyalty; `suddenMoveChance` loyalty damping.
- Modify `src/engine/season/advance.ts`, `src/engine/career/offseason.ts` — weekly hook, calendar stop on `tradeOffers`.
- Modify `src/worker/gmOps.ts`, `src/ui/store.ts` — ops and actions.
- Create `src/ui/screens/career/Agent.tsx`, `AgentOffers.tsx`; modify `ContractChoice.tsx`, `src/ui/App.tsx`, `src/ui/nav.ts`.
- Tests: `tests/engine/career.agentTeams.test.ts`, `career.agent.test.ts` (loyalty, scouting, requests, teammate), `tests/ui/careerAgent.test.tsx`.

Shared test helper: copy the `active(seed)`/`me(l)`/`vet` helpers pattern from `tests/engine/career.contracts.test.ts` into a new `tests/engine/agentFixtures.ts` (export `active`, `me`) in Task 1.

---

### Task 1: Types, team labels and suitor reasons

**Files:**
- Modify: `src/engine/career/types.ts`
- Create: `src/engine/career/agentTeams.ts`, `tests/engine/agentFixtures.ts`
- Test: `tests/engine/career.agentTeams.test.ts`

**Interfaces:**
- Produces (types.ts):
  - `type TeamLabel = 'rebuilding' | 'competitive' | 'contender'`
  - `type ReasonId = 'needsRole' | 'buildAround' | 'vetForKids' | 'contenderPiece'`
  - `interface Suitor { teamId: string; label: TeamLabel; reason: ReasonId; reasonText: string; interest: number; role: RoleId; capRoom: boolean }` (`RoleId` from `trust.ts`)
  - `interface AgentTradeOffer { toTeamId: string; back: Asset[]; text: string }` (`Asset` from `gm/trade.ts`; for a teammate request `back` is what his team receives)
  - `interface AgentState { loyal: { teamId: string; since: number } | null; availableSince?: number; preferred?: string[]; request?: { kind: 'self' | 'teammate'; targetId?: string; since: number; shortlist?: string[] } | null; cooldownUntil?: number; scouting?: Suitor[]; scoutedAt?: number; tradeOffers?: AgentTradeOffer[] | null; tradeOffersFor?: { kind: 'self' | 'teammate'; targetId: string } | null }`
  - `CareerOffer` gains `label?: TeamLabel; reason?: ReasonId; reasonText?: string`; `CareerState` gains `agent?: AgentState`.
- Produces (agentTeams.ts): `teamLabel(l: League, teamId: string): TeamLabel`; `suitorReason(l: League, teamId: string, p: Player): { id: ReasonId; text: string } | null`; `LABEL_TEXT: Record<TeamLabel, string>` (`Rebuilding`/`Competitive`/`Contender`).

- [ ] **Step 1: Write failing tests** in `career.agentTeams.test.ts`: `labels split the league by strength` (on a fresh career league, the top-ranked team by `strengthOrder` is `'contender'`, the bottom is `'rebuilding'`, and all three labels occur); `label uses record once a team has 10 games` (set `standingsOf` inputs by playing 12 days, the best-record team is never `'rebuilding'`); `needsRole when nobody at his position is within 4 OVR in the team's top 8` (clear/replace a team's roster ratings so that holds → `suitorReason(...).id === 'needsRole'`); `buildAround for a Rebuilding or Competitive team with cap room that has no needsRole`; `returns null for a team with no reason`; `agent state survives a JSON round trip` (`JSON.parse(JSON.stringify(l)).career.agent` equals what was set).
- [ ] **Step 2: Run** `npx vitest run tests/engine/career.agentTeams.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Add the types** to `types.ts` exactly as listed above.
- [ ] **Step 4: Implement `teamLabel`**: after 10 games use win pct blended 50/50 with strength rank percentile (`strengthOrder`, `standingsOf` from `gm/value.ts`); before, rank alone. Top third `contender`, bottom third `rebuilding`, middle `competitive`. `teamMode` stays untouched.
- [ ] **Step 5: Implement `suitorReason`** (deterministic, no rng): `needsRole` = no player at `p.pos` within 4 `ovrOf` points of him in the team's top 8 by `ovr`; `buildAround` = label not `contender`, cap room for his ask (`!capProblem(l, teamId, { addSalary: askSalary(l, p), addCount: 1 })`); `vetForKids` = `rebuilding` and roster average age under 24 and he is 27+; `contenderPiece` = `contender` and he would rank top 6 on that team. Check in that priority order; `null` if none. Text is one short sentence per id.
- [ ] **Step 6: Create `tests/engine/agentFixtures.ts`** exporting `active(seed)` and `me(l)` (same bodies as in `career.contracts.test.ts`).
- [ ] **Step 7: Run** the test file — expect PASS; `npm run typecheck` — clean.
- [ ] **Step 8: Commit** `feat(career): team labels and suitor reasons`.

---

### Task 2: Labels and reasons in contract offers

**Files:**
- Modify: `src/engine/career/contracts.ts` (`contractOffers`), `src/ui/screens/career/ContractChoice.tsx`
- Test: `tests/engine/career.agent.test.ts` (new), extend `tests/ui/careerAgent.test.tsx` (new)

**Interfaces:**
- Consumes: `teamLabel`, `suitorReason`, `LABEL_TEXT` (Task 1).
- Produces: every non-minimum offer from `contractOffers(l)` has `label`, and `reason`/`reasonText` when `suitorReason` is non-null.

- [ ] **Step 1: Write failing tests**: `offers carry the team label` (every offer has `label` equal to `teamLabel(l, o.teamId)`); `a team with a reason outranks an equal team with none` (stub: pick two candidate teams' score ordering via `contractOffers` over a seed where one has `needsRole`; assert the reason team appears and offers with `reason` come first among the non-minimum offers); `the minimum deal is still always present`. UI test: render `ContractChoice` with a league whose `career.offers` has one offer with `label: 'contender'`, `reasonText: 'X'`; assert both strings appear.
- [ ] **Step 2: Run** both files — expect FAIL.
- [ ] **Step 3: Extend `contractOffers`**: set `label`; compute `suitorReason` per team; `v` gets a `+0.12 × salary` bonus when a reason exists and `−0.1 × salary` when none and the team is not `current`; set `reason`/`reasonText`. Keep the minimum deal as is (label only).
- [ ] **Step 4: Render in `ContractChoice`**: a small chip with `LABEL_TEXT[o.label]` next to the team name and `o.reasonText` under the note (muted).
- [ ] **Step 5: Run** the two test files and the existing `tests/engine/career.contracts.test.ts` — expect PASS.
- [ ] **Step 6: Commit** `feat(career): suitor labels and reasons on contract offers`.

---

### Task 3: Loyalty

**Files:**
- Create: `src/engine/career/agent.ts`
- Modify: `src/engine/career/contracts.ts` (`contractOffers`, `suddenMoveChance`, `acceptOffer`, `rollSuddenMove`)
- Test: `tests/engine/career.agent.test.ts`

**Interfaces:**
- Produces (agent.ts): `agentOf(l: League): AgentState` (creates `{ loyal: null }` on `l.career.agent` when missing); `stardomOf(l: League, p: Player): number` (0..1: `1` when trust role is `'star'`, else from `fanOf`); `isStar(l: League, p: Player): boolean` (role `'star'` or `stardomOf ≥ 0.8`); `declareLoyal(l: League): string | null` (error text or null); `retractLoyalty(l: League): void` (costs: trust −3 via `ensureTrust`, fan buzz −5 on him — builder: write buzz through the same path other stories use; never write `fans.base`); `agentBlocked(l: League): string | null` (shared guard: not `active`, no team, `!tradesOpen(l)`, `c.offers`, `c.alert`, `c.retirement`, `agent.tradeOffers`, or `l.day < cooldownUntil` for requests — returns the refusal text); `agentWaiting(l: League): boolean` (true when `agent.tradeOffers?.length`).
- Consumes: `trust.ts` `ensureTrust`, `stories/sentiment.ts` `fanOf`.

- [ ] **Step 1: Write failing tests**: `declareLoyal sets loyal to his team` ; `declareLoyal refuses when already loyal / no team / offers pending`; `a loyal player always gets his team's re-sign offer, even over the cap` (fill the team cap with `capProblem` true for a normal offer, expire his contract, assert `contractOffers(l)[0].teamId === his team` and note starts with `Re-sign`); `loyal offer pays more for a star` (set trust role `'star'`: salary ≥ `askSalary × 1.0`, and `stardom 0` salary within ±4% of ask; the star's is higher by at least 4%); `loyal leaves at most one other non-minimum offer`; `loyal top-6 player's sudden trade chance is at most 25% of his unloyal chance and cut is 0` (`suddenMoveChance`); `trade away clears loyalty` (`acceptOffer` to another team, and `rollSuddenMove` forcing a trade, both set `agent.loyal = null`); `retractLoyalty clears loyal and lowers trust`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement `agent.ts` helpers** as signed above (`declareLoyal` also sets small city fan buzz via `ping`-free direct buzz bump of +3 on him).
- [ ] **Step 4: `contractOffers`**: when `loyal?.teamId === p.teamId` and `status === 'active'`: bypass `capProblem` for that team; set its salary to `ask × (1.0 + 0.08 × stardomOf)` (rounded to 100, clamped); keep at most one other non-minimum offer. Note stays `Re-sign · …`.
- [ ] **Step 5: `suddenMoveChance`**: when loyal and team rank ≤ 6 (`rank` already computed): `trade × 0.25`, `cut = 0`.
- [ ] **Step 6: Clear loyalty** on any move off his team: in `acceptOffer` (when team changes) and both branches of `rollSuddenMove` (cut and trade).
- [ ] **Step 7: Run** the file and `career.contracts.test.ts` — expect PASS.
- [ ] **Step 8: Commit** `feat(career): declare loyalty`.

---

### Task 4: Scouting report and preferred teams

**Files:**
- Modify: `src/engine/career/agent.ts`, `src/engine/career/contracts.ts` (tie-break), `src/engine/season/advance.ts`
- Test: `tests/engine/career.agent.test.ts`

**Interfaces:**
- Produces: `refreshScouting(l: League): void` (writes `agent.scouting` ≤ 6 suitors sorted by `interest` descending, sets `scoutedAt = l.day`); `setPreferred(l: League, teamIds: string[]): void` (max 3, ignores unknown teams and his own); `agentSituation(l: League): { record: string; morale: number; role: RoleId; label: TeamLabel; leverage: 'high' | 'medium' | 'low' }` for the UI.
- Consumes: `suitorReason`, `teamLabel`, `projectRole` is UI-only: use `trust.ts` `roleAt` against his `ovrOf` rank for `Suitor.role` (builder: same rank-based projection as `projectRole` in `careerUi.ts`; extract it to the engine if cheaper than duplicating).

- [ ] **Step 1: Write failing tests**: `scouting lists up to 6 suitors with reasons, none from his own team`; `interest is higher for a team with a reason and cap room`; `scouting is deterministic for the same save` (call twice → deep equal); `refreshScouting runs weekly in season` (sim 8 days via `simDays`, `scoutedAt` is set and ≥ 1); `preferred teams get an interest bump but no guarantee` (a preferred team with no reason is still not first when another has reason + cap room); `setPreferred keeps at most 3 and drops his own team`; `a preferred team gets +0.05 × salary in contractOffers ordering` (tie-break only).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement `refreshScouting`**: for each other team, `interest = needScore + 0.5 × valueToThem + capRoom bonus + preferred nudge`; use `playerValue(l, p, teamMode(l, teamId))` for value; drop teams without a reason; top 6.
- [ ] **Step 4: Implement `setPreferred` and `agentSituation`** (leverage: high when `isStar`; medium when trust role is `starter`/`sixthMan`; low otherwise).
- [ ] **Step 5: Wire the weekly refresh** in `stepDay` (`advance.ts`, the same `league.day % 7 === 3` spot) via a new `weeklyAgent(league: League, rng: Rng): boolean` exported from `agent.ts` (returns true when it changed the player's team or created offers; for now it only refreshes scouting and returns false). Also call `refreshScouting` at the start of free agency (where `contractOffers` is set in `offseason.ts:27`).
- [ ] **Step 6: Run** the file and `tests/engine/career.play.test.ts` — expect PASS.
- [ ] **Step 7: Commit** `feat(career): scouting report and preferred teams`.

---

### Task 5: His own trade request and "available"

**Files:**
- Modify: `src/engine/career/agent.ts`, `src/engine/career/contracts.ts` (export `fairTrade` and add `fairTradeRelaxed`), `src/engine/season/advance.ts`, `src/engine/career/offseason.ts`
- Test: `tests/engine/career.agent.test.ts`

**Interfaces:**
- Produces: `setAvailable(l: League, on: boolean): string | null`; `requestTrade(l: League, shortlist?: string[]): string | null` (refusal text or null; sets `request`); `weeklyAgent(l, rng)` now resolves an open request first; `pickTradeOffer(l: League, index: number): void`; `declineTradeOffers(l: League): void`.
- Produces (contracts.ts): `export function fairTrade(l, from, p, rng, only?: string[]): { to: string; back: Asset[] } | null` (existing function, now exported and optionally restricted to a team list); `fairTradeRelaxed(l, from, p, rng, only?: string[]): { to: string; back: Asset[] } | null` which tries `fairTrade` then four times with the buyer's required margin lowered by 25% steps down to 0, returning the first package that his current team still values at or above 70% of the player's value to it; null only if none exists at all.
- Constants: `AGENT = { cooldown: 21, deniedCooldown: 35, starCost: { trust: 8, fans: 6 }, plainCost: { trust: 4 }, deniedMorale: -4, availableOdds: 2.5, offersMax: 3 }`.

- [ ] **Step 1: Write failing tests**: `requestTrade refuses after the deadline / with offers pending / during cooldown / without a team`; `a star request ends in tradeOffers within one weekly step` (set trust role `'star'`, advance to the next `day % 7 === 3`, `agent.tradeOffers.length` between 1 and 3, `request` cleared, `cooldownUntil` set); `a star request with a team that nobody can afford still produces an offer` (set every other team's cap full via salaries so `fairTrade` fails; `fairTradeRelaxed` finds one or the request still produces ≥ 1 offer — use a seed where relaxation is needed and assert the offer's package passes the 70% floor); `pickTradeOffer executes the trade, moves userTeamId, clears loyalty and offers`; `declineTradeOffers clears them and keeps cooldown`; `non-star request odds rise with low morale, low trust and a bad record and fall with a good one` (call an exported pure `requestOdds(l, p): number` — add it to `agent.ts` and assert monotonic in morale and trust); `a denied request costs morale and sets deniedCooldown`; `setAvailable(true) raises the weekly trade chance in suddenMoveChance (×AGENT.availableOdds) and sets availableSince`; `calendar stops while tradeOffers is pending` (`simDays` does not advance a day when `agent.tradeOffers` is non-empty); `request is cleared if he leaves the team another way`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Export `fairTrade`**, add the optional `only` team filter, add `fairTradeRelaxed`.
- [ ] **Step 4: Implement `requestTrade`** (guard via `agentBlocked`; sets `request = { kind: 'self', since: l.day, shortlist }`) and `setAvailable`.
- [ ] **Step 5: Implement `requestOdds(l, p): number`** (0..1): from `morale`, trust score, team label vs his tier, `1 − core`-style importance; stars return 1.
- [ ] **Step 6: Implement the self-request branch of `weeklyAgent`**: star → collect up to `AGENT.offersMax` distinct packages (shortlist teams first, then others) with `fairTradeRelaxed`, store as `tradeOffers` with `tradeOffersFor = { kind: 'self', targetId: him }`, apply `starCost`; non-star → roll `requestOdds` with `storyRng(l, 823)`; success makes offers via `fairTrade` (strict), failure applies `deniedMorale` and `deniedCooldown`. Both set `cooldownUntil = l.day + cooldown` and clear `request`. Also an "available" player: each weekly step, if no offers and `fairTrade` finds a package, 40% chance (rng) to create one offer.
- [ ] **Step 7: Implement `pickTradeOffer` / `declineTradeOffers`**: pick runs `executeTrade` exactly as `rollSuddenMove` does for him (`userTeamId`, rotation refresh, log, alert of kind `'trade'`, loyalty cleared). Add a `ping` inbox note.
- [ ] **Step 8: Calendar stop**: add `|| agentWaiting(league)` at the four existing stop sites (`advance.ts:145,222,266`, `offseason.ts:41`).
- [ ] **Step 9: Hook order** in `stepDay`: `moved = ... (weeklyAgent(league, rng) || !!rollSuddenMove(...))` so a resolved request skips the sudden roll that week.
- [ ] **Step 10: Run** the file plus `career.contracts.test.ts`, `career.play.test.ts`, `tests/worker/patch.test.ts` — expect PASS.
- [ ] **Step 11: Commit** `feat(career): trade request and available`.

---

### Task 6: Teammate trade requests

**Files:**
- Modify: `src/engine/career/agent.ts`
- Test: `tests/engine/career.agent.test.ts`

**Interfaces:**
- Produces: `requestTeammateTrade(l: League, targetId: string): string | null`; `teammateOdds(l: League, targetId: string): number` (0..1, pure); weekly resolution inside `weeklyAgent`.
- `teammateOdds` inputs: his coach trust score, `stardomOf`, and his importance (`productionRank`/OVR rank, same inputs as `suddenMoveChance`); the target's own importance lowers it (a teammate who is a core piece is harder to move).

- [ ] **Step 1: Write failing tests**: `teammateOdds rises with his trust, stardom and importance` (three one-factor comparisons); `odds fall when the target is a top-3 player`; `requestTeammateTrade refuses for a player not on his team, for himself, during cooldown, and when blocked`; `a granted request trades the teammate to a CPU team and refreshes the rotation` (force success by setting trust role `'star'` and the target to the 12th man; after the weekly step the target's `teamId` differs and the new players are on his roster, `roster ≤ ROSTER_MAX`); `denied: trust and morale drop slightly and cooldown is set`; `a target who left the team before resolution resolves as denied without throwing` (move the target away with `executeTrade` in the test).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement `teammateOdds` and `requestTeammateTrade`** (sets `request = { kind: 'teammate', targetId, since }`).
- [ ] **Step 4: Resolve in `weeklyAgent`**: roll `teammateOdds` with `storyRng(l, 831)`; success → `fairTrade(l, his team, target, rng)` (strict value bar, no relaxation); if a package exists execute it directly (a CPU-side trade, `executeTrade`, refresh both rotations, log + inbox ping) — no choice screen; if none, treat as denied with text "front office isn't selling". Costs and cooldown per `AGENT`.
- [ ] **Step 5: Run** the file — expect PASS; `npm run typecheck`.
- [ ] **Step 6: Commit** `feat(career): teammate trade requests`.

---

### Task 7: Worker ops and store actions

**Files:**
- Modify: `src/worker/gmOps.ts`, `src/ui/store.ts`
- Test: `tests/worker/agentOps.test.ts` (new)

**Interfaces:**
- Produces ops (add to `GmMutation` and `GM_OPS`): `careerDeclareLoyal`, `careerRetractLoyalty`, `careerSetAvailable { on: boolean }`, `careerRequestTrade { shortlist?: string[] }`, `careerRequestTeammateTrade { targetId: string }`, `careerPickTradeOffer { index: number }`, `careerDeclineTradeOffers`, `careerSetPreferred { teamIds: string[] }`. Each returns `{ notice: errorText }` when the engine function returns a string, else `{}`.
- Store: no new store methods; the UI calls `move({ op: ... }, { career: true })` as `Development.tsx` does.

- [ ] **Step 1: Write failing test** `tests/worker/agentOps.test.ts` (follow the existing worker gm op tests' style in `tests/worker/`): each op on an active career league returns without throwing; `careerDeclareLoyal` twice returns a notice the second time; the new ops are all in `isGmMutation`; in a career league `act` without `{ career: true }` is still refused (existing behavior, assert for the new op name).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Add the union members, `GM_OPS` entries and `case` branches** calling the Task 3–6 functions.
- [ ] **Step 4: Run** the test and `tests/worker/*` — expect PASS.
- [ ] **Step 5: Commit** `feat(career): agent worker ops`.

---

### Task 8: Agent screen and trade-offer pop-up

**Files:**
- Create: `src/ui/screens/career/Agent.tsx`, `src/ui/screens/career/AgentOffers.tsx`
- Modify: `src/ui/App.tsx` (lazy route `/career/agent`, mount `AgentOffers` next to `ContractChoice`), `src/ui/nav.ts` (`AGENT: NavItem = { to: '/career/agent', label: 'Agent', icon: 'chat', match: ['/career/agent'] }`, added after `DEVELOPMENT` in `withCareerGroups` and in `careerTabs`)
- Test: `tests/ui/careerAgent.test.tsx`

**Interfaces:**
- Consumes: ops from Task 7, `agentSituation`, `LABEL_TEXT`, `Suitor` list, `requestOdds`/`teammateOdds` (shown as a plain word: Likely / Possible / Unlikely).
- `AgentOffers` renders over everything while `career.agent.tradeOffers?.length`: each offer shows team, label chip, what comes back, and Accept/Decline buttons calling `careerPickTradeOffer` / `careerDeclineTradeOffers`.

- [ ] **Step 1: Write failing UI tests** (pattern of `tests/ui/careerGate.test.ts` and `eventModal.test.tsx`): `Agent screen shows situation, loyalty button, request buttons and a scouting row with label chip and reason`; `Request trade button shows its cost text and is disabled with a cooldown message while cooldown is active`; `loyal state shows "Loyal to <team>" and a Retract button`; `AgentOffers appears when tradeOffers is set and Accept calls the pick op with that index`; `nav includes Agent only in career leagues`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Build `Agent.tsx`** per the spec sketch: situation card; loyalty toggle; "I'm available" toggle; Request trade (with an optional shortlist picker from scouting rows, max 3); teammate picker (roster list with the odds word); scouting list with label chip and reason; open request status line. Use existing `panel`/`btn`/`stack` classes and `teamFull`/`money` from `ui/util`.
- [ ] **Step 4: Build `AgentOffers.tsx`**, route, nav entry and mount.
- [ ] **Step 5: Run** the UI test file, then `npm test` and `npm run typecheck` — expect all green.
- [ ] **Step 6: Open the app** (`npm run dev`, a MyCareer league) and check the Agent screen at desktop and phone width with Playwright (pre-installed): screenshot, no console errors; request a trade as a star-trust league via a dev save edit, accept an offer.
- [ ] **Step 7: Commit** `feat(career): Agent screen and trade offers`.

---

### Task 9: Docs and ship

**Files:**
- Modify: `CLAUDE.md` (a short Agent bullet under Project basics: module, state, hooks, costs), mark the spec's calls as built if any deviated (no version bump).

- [ ] **Step 1: Update `CLAUDE.md`** with the Agent bullet (files, `AgentState`, `weeklyAgent` hook order, `AGENT` tunables, no version bump).
- [ ] **Step 2: Run** `npm test` and `npm run typecheck` — expect green.
- [ ] **Step 3: Commit, push the branch**, fast-forward/merge into `main`, `git push origin main`.
- [ ] **Step 4: Watch the "Deploy to GitHub Pages" run** (`gh api repos/ceyanang/ball-ball-manager/actions/runs?per_page=5`) until it finishes; if it fails, fix before reporting done.
- [ ] **Step 5: Tell the owner** the site is updated.

---

## Self-review notes

- Spec coverage: labels/reasons (T1–2), loyalty (T3), scouting/preferred (T4), own request + available + star relaxation + cooldown (T5), teammate (T6), state/hooks/ops (T4–7), UI (T8), tests (each task), no-bump deviation stated up front.
- Names checked across tasks: `agentOf`, `agentBlocked`, `agentWaiting`, `weeklyAgent`, `fairTrade(+Relaxed)`, `requestOdds`, `teammateOdds`, `AGENT`, `AgentState.tradeOffers`.
