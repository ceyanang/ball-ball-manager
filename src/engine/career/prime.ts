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

/** Prime seasons he played aged 30 or older. */
export const primeYearsPast29 = (s: PrimeState): number => {
  let n = 0
  for (let i = 0; i < PRIME.years; i++) if (s.startAge + i >= 30) n++
  return n
}
