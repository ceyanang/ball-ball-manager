import type { League } from '../types'
import { spOf } from './training'

/**
 * Enter your prime: once per career, between 22 and 28, he pays 100 SP for four seasons of a sim-only boost (see
 * `PRIME_FX` in `sim/game.ts`). Stored ratings and OVR never see it. A prime still running past 29 costs an exit hit
 * when it ends (`exitHit` in `decline.ts`).
 */
export const PRIME = { cost: 100, years: 4, minAge: 22, maxAge: 28 }

export interface PrimeState { startSeason: number; endSeason: number; startAge: number; ended?: boolean }

export type PrimeCheck = { ok: true } | { ok: false; reason: string }

export function canEnterPrime(l: League): PrimeCheck {
  const c = l.career
  const p = c ? l.players[c.playerId] : null
  if (!c || !p) return { ok: false, reason: 'No player.' }
  if (c.status !== 'active') return { ok: false, reason: 'Your career is not active.' }
  if (c.prime) return { ok: false, reason: 'You already used your prime.' }
  if (p.age < PRIME.minAge) return { ok: false, reason: `Your prime opens at ${PRIME.minAge}.` }
  if (p.age > PRIME.maxAge) return { ok: false, reason: `Your prime had to start by ${PRIME.maxAge}.` }
  if (spOf(c) < PRIME.cost) return { ok: false, reason: `Needs ${PRIME.cost} SP.` }
  return { ok: true }
}

export function enterPrime(l: League): PrimeState {
  const check = canEnterPrime(l)
  if (!check.ok) throw new Error(check.reason)
  const c = l.career!
  const p = l.players[c.playerId]
  c.sp = spOf(c) - PRIME.cost
  // In the offseason the season just played is still `l.season` (and he has already aged): start with the next one.
  const start = l.phase === 'offseason' ? l.season + 1 : l.season
  c.prime = { startSeason: start, endSeason: start + PRIME.years - 1, startAge: p.age }
  c.log.push({ season: l.season, text: `Entered his prime at ${p.age}.` })
  return c.prime
}

/** His prime is running in `season` (default: this one). */
export function primeActive(l: League, season = l.season): boolean {
  const s = l.career?.prime
  return !!s && l.career!.status === 'active' && season >= s.startSeason && season <= s.endSeason
}

/** Seasons the boost takes to ease off after a prime that ended before 30 (a late prime drops at once). */
export const PRIME_FADE = 2

/**
 * How much of the prime boost he has in `season` (0-1): 1 during the prime, then easing off over `PRIME_FADE` seasons
 * (2/3, 1/3) so he doesn't fall off a cliff, unless the prime ran past 29: then it is gone the season after.
 */
export function primeStrength(l: League, season = l.season): number {
  const s = l.career?.prime
  if (!s || l.career!.status !== 'active' || season < s.startSeason) return 0
  if (season <= s.endSeason) return 1
  if (primeYearsPast29(s) > 0) return 0
  const after = season - s.endSeason
  return after <= PRIME_FADE ? 1 - after / (PRIME_FADE + 1) : 0
}

/** Prime seasons he played aged 30 or older. */
export const primeYearsPast29 = (s: PrimeState): number => {
  let n = 0
  for (let i = 0; i < PRIME.years; i++) if (s.startAge + i >= 30) n++
  return n
}
