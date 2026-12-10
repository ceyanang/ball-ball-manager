import type { Rng } from '../rng'
import type { League, Player } from '../types'
import { ovrOf } from './careerOvr'
import { RATING_KEYS } from '../player/ratings'
import { ageDecline, applyLoss, exitHit, rollLoss } from './decline'
import { primeYearsPast29 } from './prime'

/**
 * Offseason aging for the followed player (replaces the normal development roll): nothing happens while he is young;
 * from 30 every rating and its ceiling lose points for good (`decline.ts`). His POT is 99 until 30, then his ceiling is today.
 */
export function ageCareerPlayer(l: League, p: Player, rng: Rng): void {
  ageDecline(l, p, rng)
  const prime = l.career?.prime
  if (prime && !prime.ended && l.season >= prime.endSeason) {
    prime.ended = true
    const years = primeYearsPast29(prime), dur = p.ratings.overallDurability
    if (years > 0) for (const k of RATING_KEYS) applyLoss(l, p, k, rollLoss(rng, exitHit(years, k, dur)), 'prime ended')
  }
  p.pot = p.age >= 30 ? ovrOf(p) : 99
}
