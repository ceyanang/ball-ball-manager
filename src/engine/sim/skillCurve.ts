import { computePillars, PILLAR_KEYS, RATING_KEYS, RATING_MAX, type PillarKey } from '../player/ratings'
import type { Player, Position, Ratings } from '../types'

/**
 * Diminishing returns on in-game ratings: a point counts fully up to `knee`, then at `slope` (per-key overrides in
 * `keySlope`). An 80 gets most of what a 99 gets; a 99 is an edge, not a different sport. Threes compress least, so a
 * true 99 shooter stays elite. Only `simGame` sees this (via `simRatings`); stored ratings, OVR and value never do.
 * Spec: docs/superpowers/specs/2026-12-09-skill-curve-design.md
 */
export const CURVE = {
  knee: 80,
  slope: 0.5,
  /** Free throws are uncontested: a 90% shooter stays a 90% shooter (slope 1 = no compression). */
  /** Defense and the glass compress less than other skills, so a dominant defender or rebounder stays felt. */
  keySlope: { threePointShot: 0.6, freeThrow: 1, interiorDefense: 0.75, perimeterDefense: 0.75, block: 0.75, steal: 0.65, defensiveRebound: 0.65, offensiveRebound: 0.65 } as Partial<Record<keyof Ratings, number>>,
  /** Keys read by things other than skill formulas (energy, injuries, intangibles): left as stored. */
  skip: ['intangibles', 'stamina', 'overallDurability'] as (keyof Ratings)[],
}

export function curveRating(v: number, slope: number = CURVE.slope): number {
  return v <= CURVE.knee ? v : CURVE.knee + (v - CURVE.knee) * slope
}

const SKIP = new Set(CURVE.skip)

/** A new ratings object with the curve applied per key. */
export function curveRatings(r: Ratings): Ratings {
  const out = { ...r }
  for (const k of RATING_KEYS) if (!SKIP.has(k)) out[k] = curveRating(r[k], CURVE.keySlope[k] ?? CURVE.slope)
  return out
}

/**
 * Versatility: strong (≥ `from`) pillars outside his position's core (`CORE`) — a big who also passes and guards the
 * perimeter, a wing who also rebounds and protects the rim. From `minExtra` such pillars he plays every non-jumper skill
 * `per` points better per extra pillar, up to `cap`. A standard good big (finishing, interior D, boards) gets nothing.
 */
export const VERSA = { from: 78, minExtra: 2, per: 0.8, cap: 2.4 }
export const CORE: Record<Position, readonly PillarKey[]> = {
  PG: ['playmaking', 'shooting'],
  SG: ['shooting', 'perimeterDefense'],
  SF: ['shooting', 'finishing'],
  PF: ['finishing', 'interiorDefense', 'rebounding'],
  C: ['finishing', 'interiorDefense', 'rebounding'],
}
/** Jump shots are a shooter's own craft (ratings and shooting badges): versatility never lifts them. */
const NO_VERSA = new Set<keyof Ratings>(['threePointShot', 'midRangeShot', 'freeThrow', 'shotIQ', 'offensiveConsistency'])

export function versatilityBonus(r: Ratings, pos: Position): number {
  const pillars = computePillars(r, pos)
  const core = CORE[pos] ?? []
  const n = PILLAR_KEYS.filter((k) => !core.includes(k) && pillars[k] >= VERSA.from).length
  if (n < VERSA.minExtra) return 0
  return Math.min(VERSA.cap, (n - VERSA.minExtra + 1) * VERSA.per)
}

/** The ratings `simGame` plays him at: his boosted (play-style) ratings curved, plus his versatility bonus (not on jumpers). */
export function simRatings(p: Pick<Player, 'ratings' | 'pos'>, boosted: Ratings): Ratings {
  const out = curveRatings(boosted)
  const bonus = versatilityBonus(p.ratings, p.pos)
  if (bonus > 0) for (const k of RATING_KEYS) if (!SKIP.has(k) && !NO_VERSA.has(k)) out[k] = Math.min(RATING_MAX, out[k] + bonus)
  return out
}
