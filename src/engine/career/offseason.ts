import { FA_DAYS } from '../gm/roster'
import { advanceOffseason, simFreeAgency, startNewSeason } from '../gm/offseason'
import { contractOffers } from './contracts'
import { agentWaiting, refreshScouting } from './agent'
import { retirementPrompt } from './retirement'
import { awardSp } from './training'
import { snapshotSummer } from './summer'
import { Rng } from '../rng'
import type { League } from '../types'

/** Training camp SP by age during the season just played (he ages at the new season): 20-22 -> 60, 23-24 -> 45, 25-26 -> 30, 27-28 -> 15. */
export const campSp = (age: number): number => (age <= 22 ? 60 : age <= 24 ? 45 : age <= 26 ? 30 : age <= 28 ? 15 : 0)

/** Right after the Finals: if his contract is up, he gets a choice before anything else happens. */
export function onCareerOffseasonStart(l: League): void {
  const c = l.career
  if (!c || c.status !== 'active') return
  snapshotSummer(l)
  const p = l.players[c.playerId]
  // A retirement prompt comes first; if he refuses, his contract decision follows.
  const r = retirementPrompt(l)
  c.seasonInjury = false
  if (c.campSeason !== l.season) {
    c.campSeason = l.season
    awardSp(l, campSp(p.age), 'Training camp')
  }
  if (r) c.retirement = r
  else if (p.contract && p.contract.expires <= l.season) { refreshScouting(l); c.offers = contractOffers(l) }
}

/**
 * Runs the whole offseason for a career: awards, draft, re-signing and free agency all happen for the CPU teams,
 * and the new season starts. Stops (`paused`) whenever he owes a decision (a contract choice). With `stopAtReady`
 * it stops once the summer is done (`ready`, before the new season) so the team-changes recap can be shown.
 */
export function careerAdvanceOffseason(l: League, opts: { stopAtReady?: boolean; /** Work on `l` in place (see `SimOpts.owned`). */ owned?: boolean } = {}): { status: 'paused' | 'ready' | 'newSeason' | 'idle'; league: League } {
  if (l.phase !== 'offseason' || !l.offseason) return { status: 'idle', league: l }
  const next = opts.owned ? l : structuredClone(l)
  const r = new Rng(next.rng)
  snapshotSummer(next)
  for (let guard = 0; guard < 30; guard++) {
    if (next.career?.offers || next.career?.retirement || agentWaiting(next)) return { status: 'paused', league: next }
    // A reborn rookie waits for his own draft night: the real draft does not start without him.
    if (next.career?.status === 'draftNight') return { status: 'paused', league: next }
    const os = next.offseason
    if (!os) break
    if (os.step === 'ready') {
      if (opts.stopAtReady) return { status: 'ready', league: next }
      startNewSeason(next, r)
      return { status: 'newSeason', league: next }
    }
    if (os.step === 'freeAgency') simFreeAgency(next, r, FA_DAYS)
    else advanceOffseason(next, r)
  }
  return { status: 'paused', league: next }
}
