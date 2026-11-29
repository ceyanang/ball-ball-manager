import { RATING_KEYS, RATING_MAX } from '../player/ratings'
import type { League, Player, Position, Ratings } from '../types'
import { START_FRACTION, makeBuild, startRatings } from './build'
import { START_OVR, careerOvr } from './careerOvr'

/**
 * Karma rebirth: after a career ends, the next MyCareer player can start further along. A career that peaked at 99
 * earns the full boost (a rookie who reads 80 instead of 68); a lower peak still earns a boost: every finished career
 * carries at least +KARMA_MIN, and the share grows fastest over the first points above 68 (square-root curve), so a
 * solid career that never got near 99 still pays off. The boost is real
 * strength: his start ratings sit further toward his max build (the 68 anchor of his Career OVR does not move), so a
 * reborn 80 plays like an 80. Training prices read his growth since draft night, not his boosted OVR, so they stay cheap.
 */
export const KARMA_START_OVR = 80
export const KARMA_BOOST = KARMA_START_OVR - START_OVR
/** The smallest boost any finished career earns, however low it peaked. */
export const KARMA_MIN = 2

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The starting Career OVR a rebirth earns from a finished career's peak (99 → 80, 84 → 76, 75 → 73, 68 or lower → 70). */
export function karmaStartOvr(peakOvr: number): number {
  const share = clamp((peakOvr - START_OVR) / (RATING_MAX - START_OVR), 0, 1)
  return START_OVR + Math.max(KARMA_MIN, Math.floor(KARMA_BOOST * Math.sqrt(share)))
}

/** The peak Career OVR of a league's finished career, or null if it has no career or it is not over yet. */
export function finishedCareerPeak(l: League): number | null {
  const c = l.career
  if (!c || c.status !== 'retired') return null
  const p = l.players[c.playerId]
  if (!p) return null
  return Math.max(careerOvr(p), ...p.ratingHistory.map((h) => h.ovr))
}

/** OVR points of karma he carries (0 for a normal start). */
export const karmaOf = (p: Player): number => p.careerBuild?.karma ?? 0

/** The share of the way from 40 to each max a reborn player starts at, so his Career OVR reads `targetOvr` (bisection). */
export function rebirthFraction(max: Ratings, pos: Position, targetOvr: number): number {
  const build = makeBuild(max, pos)
  const probe = (f: number) => careerOvr({ ratings: startRatings(max, f), pos, careerBuild: build } as Player)
  if (targetOvr <= START_OVR) return START_FRACTION
  let lo = START_FRACTION, hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (probe(mid) < targetOvr) lo = mid; else hi = mid
  }
  return hi
}

/** Start ratings for a reborn player who should read `targetOvr` on draft night. */
export function rebirthRatings(max: Ratings, pos: Position, targetOvr: number): Ratings {
  const r = startRatings(max, rebirthFraction(max, pos, targetOvr))
  for (const k of RATING_KEYS) r[k] = Math.min(r[k], k === 'intangibles' ? RATING_MAX : max[k])
  return r
}
