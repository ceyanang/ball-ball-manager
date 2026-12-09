# MyCareer slice 2 — the Agent

## Intent and why
In slice A the league decides everything about where he plays: a weekly roll can trade or cut him, and at contract time
his own team may simply not make an offer. A star cannot choose to stay, cannot demand out, and can drift into the
journeyman route through no choice of his own. Slice 2 gives him **agency** through an Agent screen: stay loyal,
ask out, shop himself, see who wants him and why.

## Goals
- A star who wants to stay can, and his team always tries to keep him.
- A star who is unhappy or wants to win now can force a move, as in the NBA.
- Every suitor (free agency, trades, scouting) has a reason that reads like basketball: it needs his role filled, or
  it is overhauling the roster around him. Every team shows a label: **Rebuilding / Competitive / Contender**.
- Teammate trade requests, resolved by coach trust, stardom and his importance to the team.

## Non-goals
Money/life layer, contract negotiation of terms, agent characters or fees, no-trade clauses, sign-and-trade,
coach firing, changing how the GM engine values players.

## Anti-goals (failure even if it "works")
- A request button that is a free exploit: moves must cost trust, fans or morale, with a cooldown.
- A star who is still stuck on a team that will not move him, or a loyal star dropped without a re-sign offer.
- Any rating edit, any use of the main `Rng` in the sim, or any change to league sim results from agent state alone.

## Constraints from the code
- Pure-TS engine, `storyRng` for all randomness here, deterministic for the save.
- In a career league every GM move goes through `act` and is refused unless marked `{ career: true }`.
- Offers/trades must still clear the existing value bars (`fairTrade`, `suggestPackage`, `AI_AI_MARGIN`); nothing
  gets a team to lose a trade on value, except that a true star's formal request relaxes the bar (see below).
- Save is `League` version 20: a new optional `career.agent` needs a version bump + migration (missing = no agent state).
- `worker/patch.ts` treats unknown keys whole; `career` is a small key, so `agent` rides along. The builder must
  confirm the patch round-trip test still passes.

## Approaches (considered)
- **A. New `career/agent.ts` module + `career.agent` state + Agent screen — chosen.** Rules in one testable place,
  reuses `fairTrade`/`contractOffers`/trust/fans, clean seam for later slices.
- B. Pop-up random events. Rejected: you wait for the agent instead of using a panel you control.
- C. Flags inside `contracts.ts`. Rejected: spreads rules through an already busy file.

## Design

### Team labels and suitor reasons (shared, pure)
- `teamLabel(l, teamId)`: Rebuilding / Competitive / Contender from record (after ~10 games) blended with
  `strengthOrder`; before that, strength order alone. A label only; `teamMode` (contend/rebuild) is left untouched.
  *(Builder's call: thresholds, e.g. top third Contender, bottom third Rebuilding.)*
- `suitorReason(l, teamId, p)`: the headline for why a team wants him, deterministic from league state:
  **Needs your role** (no one at his position within a few OVR of him in their top 8, or such a player is leaving /
  expiring), **Building around you** (Rebuilding or Competitive team with cap room and an older/ weaker core that
  would reshape the roster), **Veteran for the kids** (Rebuilding, young roster), **Contender adds a piece**
  (Contender, he'd start or be sixth man). Each reason has a short sentence.
- `contractOffers` is extended: each `CareerOffer` gains `label` and `reason`. Team selection still ranks by pay,
  quality and role, but a team with no reason (no need, nothing planned) is deprioritised. ContractChoice shows the
  label chip and reason line.

### Loyalty
- Declare loyalty (while active, on a team, not mid-alert): `agent.loyal = { teamId, since }`.
- Effects (my call, say if you want them different):
  - At contract time that team **always** appears with a re-sign offer, even over the cap (cap exception, like the
    minimum deal); a star's loyal offer is richer (up to about +8% over his ask, scaled by stardom).
  - Other suitors shrink to at most one extra offer (he gave up leverage).
  - Weekly sudden-trade odds drop sharply and a cut cannot roll while loyal and a top-6 player on his team.
  - Small fan boost for the team's city.
- Broken by: a trade he requests, the team trading him anyway, or retracting (retract costs a little trust and fans).
- Loyalty never overrides a forced move (team folds / roster crunch); it only reweights the weekly roll.

### Trade requests (yours)
- Two moves:
  - **Declare you're available** (quiet shop): sets `agent.availableSince`. Raises weekly trade odds and lets the
    scouting list grow; when a fair package exists, he gets a real trade offer to **accept or decline**.
  - **Request a trade** (formal demand): optional destination shortlist from the scouting report. Resolved at the
    next weekly step (`day % 7 === 3`), not instantly.
- **Star** requests (trust role `star`, or stardom above a bar) are near-guaranteed: the front office must move him.
  It tries `fairTrade` first; if no package clears value, the bar relaxes in steps (a star is worth less to a team
  that has to sell, "hold-out" pressure) until at least one real package exists, then he picks among up to three.
  Cost: coach trust and fan hit, morale resets, a cooldown before he can ask again.
- **Non-star** requests roll: odds from low morale, a poor team record vs his tier, low trust, and a poor fit
  (crowded roster); a denied request drops morale and sets a longer cooldown. A request can also be granted but only
  for packages that clear value (no relaxation).
- Why-he-might-ask hints: the Agent screen shows a short "your situation" block (record, morale, trust role, label)
  so the user sees when the NBA-style trigger applies. These are information only; the request is always his call.

### Teammate trade requests
- He picks a teammate and asks the front office to move him. Success odds come from his own **coach trust**,
  **stardom** and **importance to the team** (production rank / OVR rank, same inputs as `suddenMoveChance`);
  the more important he is and the better he is trusted, the more say he has.
- On success the teammate goes through `executeTrade` to a CPU team via `fairTrade`-style package (his current team
  must still win on value), and the return players join his roster (his team's rotation is refreshed).
- On failure: small trust/morale cost, cooldown, short explanation ("front office isn't selling").
- Cooldown shared with his own requests; one open request at a time; only while `tradesOpen(l)`.

### Scouting report
- `agent.scouting`: a deterministic list of up to ~6 suitors with `teamId`, label, reason, a rough "fit" (role he'd
  get, cap room) and a rating from interest (need + his value to them + cap room). Recomputed weekly in-season and at
  free agency; carries over for the user to read between weeks.
- Optional: the user may mark one team as "preferred", which is stored (`agent.preferred`) and used as the shortlist
  default for a request and as a tie-break in `contractOffers` (my call; only a nudge, never a guarantee).

### State and hooks
- `CareerState.agent?: { loyal: { teamId; since } | null; availableSince?: number; preferred?: string[];
  request?: { kind: 'self' | 'teammate'; targetId?: string; since: number; shortlist?: string[] } | null;
  cooldownUntil?: number; scouting?: Suitor[]; scoutedAt?: number; tradeOffers?: AgentTradeOffer[] | null }`.
- Weekly hook sits next to `rollSuddenMove` in `season/advance.ts` (same `day % 7 === 3`): resolve an open request
  first, then refresh scouting, then the usual sudden-move roll (skipped when a request resolved or `tradeOffers`
  is waiting). While `tradeOffers` or `offers` is waiting the calendar stops, like the contract choice does today.
- Moves (`requestTrade`, `requestTeammateTrade`, `setAvailable`, `declareLoyal`, `retractLoyalty`, `pickTradeOffer`,
  `declineTradeOffers`, `setPreferred`) are worker ops in `gmOps.ts`, marked `{ career: true }`.
- `acceptOffer`/trade execution reuse the existing paths so `userTeamId` follows him.

### UI
- New **Agent** tab (`/career/agent`, `AgentScreen`) in the career tabs: situation card, loyalty toggle, request
  buttons with their cost spelled out, teammate picker, scouting list with label chips and reasons, request status.
- Trade offers and "your agent" alerts reuse the `CareerAlert` pop-up style; `ContractChoice` shows label + reason.

### Testing
Vitest: label thresholds, reason selection (role vacancy vs overhaul), loyalty always yields a re-sign offer (incl.
over the cap) and shrinks other offers, star request always produces at least one package, non-star roll odds move
with morale/trust, teammate success monotonic in trust/stardom/importance, cooldown enforced, determinism for the
same save, no state change to the sim from agent state, migration of an old save, and the patch round-trip test.

## Slicing and size
Project-sized. Suggested order, each shippable: (1) labels + reasons + `contractOffers` display;
(2) loyalty; (3) scouting report + preferred; (4) own trade request / availability; (5) teammate requests; (6) UI polish.

## Left to the builder
Exact thresholds and numbers (star bar, odds, relaxation steps, cooldown lengths, loyalty bonus), copy for reasons
and results, the Agent screen layout, how the scouting rating is computed, the migration, and test fixtures.

## Decided by the owner
Agent panel; trade requests for self and teammates (teammate success by coach trust, stardom, importance to the
team); declare loyalty (team always tries to offer, especially for stars); declare looking for a trade out; scout
future teams; suitors in free agency/trades should need his role or be planning an overhaul; teams labelled
Rebuilding / Competitive / Contender; star trade requests near-guaranteed (cost: trust/fans), others roll. Approach A.

## Calls I made (check these)
Loyalty's costs and benefits (richer re-sign offer, fewer other offers, lower trade odds); the "available" vs
"formal request" split; relaxing the value bar for a star request; cooldowns/one request at a time; `preferred`
team as a nudge; no change to `teamMode`.
