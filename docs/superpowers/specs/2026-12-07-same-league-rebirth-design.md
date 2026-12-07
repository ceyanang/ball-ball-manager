# Same-league karma rebirth — design

## Intent
Karma rebirth today throws the world away: it starts a brand-new league from a new seed. The owner wants the reborn
rookie to enter **the same league**, so the players, rivals, teams and history they have grown attached to carry on,
and the old career stays visible (Hall of Fame, records, rivalries, old teammates). The new rookie enters **that
year's real draft**, and rebirth is only possible in the offseason **before the draft**.

## Goals
- Rebirth keeps the save: same league, same players, same history; the new rookie is added to it.
- Rebirth is offered only while the league is in the offseason before the draft (steps `awards`, `recap`, `lottery`).
- Retiring mid-season still works: after the epilogue, the game sims the rest of the season and playoffs (the player
  watches as a spectator) and stops at the start of the offseason, where Rebirth is offered.
- Draft night keeps its three questions and its stock logic, but now runs inside the league's real draft: the team
  holding the chosen real pick spends it on him, and the rest of the draft plays out around him.
- The finished career's record (log, ending, summary) is kept as a past career in the save, not overwritten.

## Non-goals
- No change to how a karma boost is earned (`karmaStartOvr`) or to the Builder's choices.
- No "watch mode" UI beyond what the sim already shows; the fast-forward is a plain sim to the offseason.
- No rebirth into a different league or a new seed (that path goes away).

## Anti-goals
- The old player must not vanish or be reset; history, HoF and records stay intact.
- Rebirth must never happen after the draft has started (no rookie appearing after his class was picked).
- The real draft must stay consistent: exactly one player per slot, no team losing or gaining a pick.

## Approaches
1. **Draft night inside the real draft (picked).** Builder adds him to the league's draft class; at the draft step the
   offseason pauses for the three questions; his stock picks a slot; the owner of that real slot drafts him; CPU teams
   draft the rest. Keeps the drama and ties him into his real class. Most work (splicing into the real order).
2. Plain real draft: he is just a prospect and CPU GMs pick him on scouting. Simplest, loses the questions, and scouts
   have no growth history on draft night so his landing spot is erratic.
3. Questions tweak his scouting report, then the real draft. Fuzzy effect of the questions, same erratic landing.

## Design (approach 1)
- **Engine — rebirth into the league** (`career/rebirth.ts`, `career/create.ts`): a `rebirthInLeague(l, build)` that
  checks `l.career.status === 'retired'`, `l.phase === 'offseason'` and the offseason step is before `draft`; archives
  the old career into `League.pastCareers` (new optional array of `{ playerId, ending, log, summary }`), then builds the
  new player the way `createCareerLeague` does (karma from the old career's peak, computed in the engine, not trusted
  from the UI), adds him to `l.draft.prospects` and sets `l.career` to a fresh `draftNight` state.
- **Engine — draft night in the real draft** (`career/draftNight.ts`, `career/offseason.ts`): `careerAdvanceOffseason`
  pauses when the draft step is reached while the career is in `draftNight`. `resolveCareerDraft` keeps its stock and
  interest math but chooses among the real `l.draft.order` slots (target slot ± 3) instead of its own neutral order;
  CPU picks before his slot run first, his slot's owner drafts him via `makePick`, then the draft continues. He is
  signed on the rookie scale as today (roster-max release kept).
- **Engine — mid-season retirement** : after `finishCareer` mid-season, a `simToOffseason` driver runs the remaining
  regular season and playoffs (no career moments, no event pauses) until `phase === 'offseason'`.
- **Save**: `League.version` 19 → 20 with a migration adding `pastCareers: []`. Metas: `careerPeak` is only set when a
  save is retired **and** rebirth is currently allowed (pre-draft offseason).
- **UI**: Ending screen shows "Sim to the offseason" when mid-season, then Rebirth; Rebirth opens the Builder with the
  save id in route state; Builder in rebirth mode calls a new store action `rebirth(build)` instead of `newCareer`, on
  the same save, then goes to Draft Night. Saves list 🔁 loads that save and opens the Builder the same way. Draft Night
  shows the real team/pick he lands at. A "Past careers" entry on the career screens lists archived careers.

## Left to the builder
- Exact names and file split; whether `simToOffseason` lives in `career/` or `season/`.
- How Draft Night presents the real draft order around him (minimal: his pick and team, like today).
- Tests: rebirth refused after the draft starts; slot integrity of the real draft; old player still retired and in HoF;
  migration; mid-season fast-forward lands at offseason `awards`.
