import { describe, expect, it } from 'vitest'
import { RATING_KEYS } from '../../src/engine/player/ratings'
import { CURVE, curveRating, curveRatings, VERSA, versatilityBonus } from '../../src/engine/sim/skillCurve'
import type { Ratings } from '../../src/engine/types'

const flat = (v: number): Ratings => Object.fromEntries(RATING_KEYS.map((k) => [k, v])) as unknown as Ratings

describe('skill curve', () => {
  it('leaves ratings at or below the knee alone and compresses above it', () => {
    expect(curveRating(80)).toBe(80)
    expect(curveRating(60)).toBe(60)
    expect(curveRating(99)).toBeCloseTo(89.5, 6)
    expect(curveRating(99, 0.7)).toBeCloseTo(93.3, 6)
  })

  it('is strictly increasing from 40 to 99', () => {
    for (let v = 40; v < 99; v++) expect(curveRating(v + 1)).toBeGreaterThan(curveRating(v))
  })

  it('curves a ratings object per key without touching skipped keys or its input', () => {
    const r = flat(95)
    const before = { ...r }
    const c = curveRatings(r)
    expect(c).not.toBe(r)
    expect(r).toEqual(before)
    for (const k of CURVE.skip) expect(c[k]).toBe(95)
    expect(c.threePointShot).toBeCloseTo(curveRating(95, CURVE.keySlope.threePointShot), 6)
    expect(c.layup).toBeCloseTo(curveRating(95), 6)
  })
})

describe('versatility bonus', () => {
  const withPillars = (n: number): Ratings => {
    // Start everything low, then lift whole pillars' inputs to 85.
    const r = flat(60)
    const groups: (keyof Ratings)[][] = [
      ['threePointShot', 'midRangeShot', 'shotIQ', 'freeThrow'],
      ['layup', 'drivingDunk', 'standingDunk', 'closeShot', 'drawFoul', 'hands', 'postControl', 'postHook', 'postFade', 'vertical', 'strength'],
      ['passAccuracy', 'passVision', 'passIQ', 'ballHandle', 'speedWithBall'],
      ['perimeterDefense', 'steal', 'passPerception', 'agility', 'speed', 'helpDefenseIQ', 'defensiveConsistency'],
      ['interiorDefense', 'block', 'helpDefenseIQ', 'strength', 'vertical', 'defensiveConsistency'],
      ['offensiveRebound', 'defensiveRebound', 'hustle', 'vertical', 'strength'],
    ]
    for (const g of groups.slice(0, n)) for (const k of g) r[k] = 85
    return r
  }

  it('pays nothing below the minimum pillar count, then grows to a cap', () => {
    expect(versatilityBonus(flat(60), 'SF')).toBe(0)
    expect(versatilityBonus(flat(99), 'SF')).toBe(VERSA.cap)
    const vals = [0, 1, 2, 3, 4, 5, 6].map((n) => versatilityBonus(withPillars(n), 'SF'))
    for (let i = 1; i < vals.length; i++) expect(vals[i]).toBeGreaterThanOrEqual(vals[i - 1])
    for (const v of vals) expect(v).toBeLessThanOrEqual(VERSA.cap)
    expect(vals[2]).toBe(0)
  })

  it('a flat 78 player maxes it; one step is VERSA.per', () => {
    expect(versatilityBonus(flat(78), 'SF')).toBe(VERSA.cap)
    expect(VERSA.per).toBe(0.8)
  })
})

describe('versatility means strengths outside his position\'s core', () => {
  it('a standard good big (finishing, interior D, boards) gets nothing; a big who also passes and guards the perimeter does', () => {
    const big = flat(60)
    for (const k of ['layup', 'drivingDunk', 'standingDunk', 'closeShot', 'drawFoul', 'hands', 'postControl', 'postHook', 'postFade', 'vertical', 'strength', 'interiorDefense', 'block', 'helpDefenseIQ', 'defensiveConsistency', 'offensiveRebound', 'defensiveRebound', 'hustle'] as (keyof Ratings)[]) big[k] = 88
    expect(versatilityBonus(big, 'C')).toBe(0)
    const unicorn = { ...big }
    for (const k of ['passAccuracy', 'passVision', 'passIQ', 'ballHandle', 'speedWithBall', 'perimeterDefense', 'steal', 'passPerception', 'agility', 'speed'] as (keyof Ratings)[]) unicorn[k] = 88
    expect(versatilityBonus(unicorn, 'C')).toBeGreaterThan(0)
  })
})
