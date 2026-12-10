import { RATING_KEYS } from '../player/ratings'
import type { Rng } from '../rng'
import type { League, Player, Ratings } from '../types'
import { CAREER_FLOOR } from './careerOvr'

/**
 * Age decline for the followed player: from 30 every rating loses points for good. A loss lowers the rating AND its
 * ceiling (`careerBuild.max`, the training cap) by the same amount, and is recorded in `careerBuild.lost`, so no SP can
 * buy it back. Athletic ratings go fastest; an `overallDurability` of 70+ slows everything.
 */
export const DECLINE = {
  /** Age the first loss lands (the offseason he turns this age). */
  start: 30,
  /** Points a year at `start`, and how much more each year after. */
  base: 0.4,
  ramp: 0.2,
  /** Athletic ratings lose this many times as much. */
  athletic: 1.6,
  /** Durability at or above `durFrom` slows loss, down to `durMin` × at 99. */
  durFrom: 70,
  durMin: 0.5,
}

export const ATHLETIC = new Set<keyof Ratings>(['speed', 'agility', 'vertical', 'stamina', 'speedWithBall'])

/** Loss multiplier from his durability: 1 below 70, falling to `DECLINE.durMin` at 99. */
export function durabilityFactor(durability: number): number {
  if (durability < DECLINE.durFrom) return 1
  const t = Math.min(1, (durability - DECLINE.durFrom) / (99 - DECLINE.durFrom))
  return 1 - (1 - DECLINE.durMin) * t
}

/** Expected (fractional) points `k` loses in the offseason he turns `age`. */
export function declineLoss(age: number, k: keyof Ratings, durability: number): number {
  if (age < DECLINE.start || k === 'intangibles') return 0
  const base = DECLINE.base + DECLINE.ramp * (age - DECLINE.start)
  return base * (ATHLETIC.has(k) ? DECLINE.athletic : 1) * durabilityFactor(durability)
}

/** A fractional loss as whole points: the integer part, plus one more with the leftover as the chance. */
export const rollLoss = (rng: Rng, x: number): number => Math.floor(x) + (rng.chance(x - Math.floor(x)) ? 1 : 0)

/** His training ceiling for `k` (lowered by age). */
export const ceilingOf = (p: Player, k: keyof Ratings): number => p.careerBuild?.max[k] ?? 99

/** Takes up to `points` off `k` and its ceiling (never below the floor) and records them as lost for good. */
export function applyLoss(l: League, p: Player, k: keyof Ratings, points: number, source: string): number {
  const b = p.careerBuild
  if (!b || points <= 0) return 0
  const n = Math.min(points, Math.max(0, b.max[k] - CAREER_FLOOR))
  if (n <= 0) return 0
  b.max[k] -= n
  b.lost = { ...(b.lost ?? {}), [k]: (b.lost?.[k] ?? 0) + n }
  const drop = Math.min(n, Math.max(0, p.ratings[k] - CAREER_FLOOR))
  p.ratings[k] = Math.min(p.ratings[k] - drop, b.max[k])
  if (drop) l.career?.growth.push({ season: l.season, day: l.day, key: k, delta: -drop, source })
  return n
}

/** One offseason of age decline (he has already turned `p.age`). */
export function ageDecline(l: League, p: Player, rng: Rng): void {
  const dur = p.ratings.overallDurability
  for (const k of RATING_KEYS) {
    const n = rollLoss(rng, declineLoss(p.age, k, dur))
    if (n) applyLoss(l, p, k, n, 'aging')
  }
}

/** Points lost per prime year he spent past 29, when that prime ends. */
export const EXIT_PER_YEAR = 2

/** Exit hit for `k` after a prime with `years` seasons past 29: 2 a year, athletic more, softened by durability. */
export function exitHit(years: number, k: keyof Ratings, durability: number): number {
  if (years <= 0 || k === 'intangibles') return 0
  return EXIT_PER_YEAR * years * (ATHLETIC.has(k) ? DECLINE.athletic : 1) * durabilityFactor(durability)
}
