import { describe, expect, it } from 'vitest'
import { MIN_SAMPLE, seasonScores, targetTier } from '../../src/engine/badges/score'
import { synthLeague, threes } from './badgeFixtures'

const filler = (add: ReturnType<typeof synthLeague>['add'], n: number) => {
  for (let i = 0; i < n; i++) {
    const pct = 0.30 + (0.10 * i) / (n - 1)
    add({ mpg: 22 + (i % 10), tally: (t) => threes(t, 150 + ((i * 37) % 250), pct), line: { ast: 3 + (i % 7) * 25, min: (22 + (i % 10)) * 40 } })
  }
}

describe('badge scores', () => {
  it('bench sniper earns, volume average does not', () => {
    const { l, add } = synthLeague()
    filler(add, 60)
    const a = add({ id: 'A', mpg: 16, tally: (t) => threes(t, 230, 0.45) })
    const b = add({ id: 'B', mpg: 36, tally: (t) => threes(t, 520, 0.35) })
    const sc = seasonScores(l, l.season)
    const tier = (id: string, k: 'catchShoot' | 'deadeye') => { const x = sc[id]?.[k]; return x ? targetTier(x.pct, x.sample, k, false) : 0 }
    expect(Math.max(tier(a.id, 'catchShoot'), tier(a.id, 'deadeye'))).toBeGreaterThanOrEqual(2)
    expect(tier(b.id, 'catchShoot')).toBe(0)
    expect(tier(b.id, 'deadeye')).toBe(0)
  })

  it('volume assists at an average rate earn no playmaking badge', () => {
    const { l, add } = synthLeague()
    for (let i = 0; i < 60; i++) add({ mpg: 24, line: { ast: Math.round((2 + (7 * i) / 59) * 24 * 40 / 36) } })
    const c = add({ id: 'C', games: 40, mpg: 34, line: { ast: Math.round(4.5 * 34 * 40 / 36) } })
    const x = seasonScores(l, l.season)[c.id]!.dimer!
    expect(targetTier(x.pct, x.sample, 'dimer', false)).toBe(0)
  })

  it('minutes cap the tier', () => {
    expect(targetTier(99, MIN_SAMPLE.deadeye, 'deadeye', false)).toBeLessThanOrEqual(2)
    expect(targetTier(99.5, MIN_SAMPLE.deadeye * 4, 'deadeye', false)).toBe(4)
  })

  it('strict is harder', () => {
    let lower = 0
    for (let pct = 60; pct <= 100; pct += 0.5) for (const k of [1, 1.5, 2, 3, 4, 6]) {
      const n = MIN_SAMPLE.clamps * k
      const loose = targetTier(pct, n, 'clamps', false), strict = targetTier(pct, n, 'clamps', true)
      expect(strict).toBeLessThanOrEqual(loose)
      if (strict < loose) lower++
    }
    expect(lower).toBeGreaterThan(0)
    expect(targetTier(87, MIN_SAMPLE.clamps * 2, 'clamps', true)).toBeLessThan(targetTier(87, MIN_SAMPLE.clamps * 2, 'clamps', false))
  })

  it('a streaky shooter ranks below a steady one with the same numbers', () => {
    const { l, add } = synthLeague()
    filler(add, 40)
    const steady = add({ id: 'steady', tally: (t) => threes(t, 250, 0.39, 0.9) })
    const streaky = add({ id: 'streaky', tally: (t) => threes(t, 250, 0.39, 2.6) })
    const sc = seasonScores(l, l.season)
    expect(sc[streaky.id]!.catchShoot!.pct).toBeLessThan(sc[steady.id]!.catchShoot!.pct)
  })
})

describe('strict ceiling', () => {
  it('an in-season check can still reach Gold and HoF with overwhelming evidence', () => {
    expect(targetTier(99.8, MIN_SAMPLE.deadeye * 2.5 * 2, 'deadeye', true)).toBe(3)
    expect(targetTier(99.8, MIN_SAMPLE.deadeye * 4 * 2, 'deadeye', true)).toBe(4)
  })
})
