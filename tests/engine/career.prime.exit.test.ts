import { describe, expect, it } from 'vitest'
import { exitHit } from '../../src/engine/career/decline'
import { ageCareerPlayer } from '../../src/engine/career/growth'
import { CAREER_FLOOR } from '../../src/engine/career/careerOvr'
import { RATING_KEYS } from '../../src/engine/player/ratings'
import { Rng } from '../../src/engine/rng'
import { active } from './career.decline.test'
import type { League } from '../../src/engine/types'

const me = (l: League) => l.players[l.career!.playerId]
/** Prime started at `startAge`; we are at the offseason right after it ended (he just turned startAge + 4). */
function ended(startAge: number, dur = 50) {
  const l = active(), p = me(l)
  p.careerBuild!.max.overallDurability = dur
  p.ratings = { ...p.careerBuild!.max }
  l.career!.prime = { startSeason: l.season - 3, endSeason: l.season, startAge }
  p.age = startAge + 4
  return { l, p }
}
const lostSum = (p: ReturnType<typeof me>) => RATING_KEYS.reduce((s, k) => s + (p.careerBuild!.lost?.[k] ?? 0), 0)

describe('late prime exit hit', () => {
  it('2 points a year past 29, athletic more, durability softer', () => {
    expect(exitHit(2, 'closeShot', 50)).toBe(4)
    expect(exitHit(2, 'speed', 50)).toBeGreaterThan(4)
    expect(exitHit(2, 'closeShot', 85)).toBeLessThan(4)
    expect(exitHit(0, 'speed', 50)).toBe(0)
  })
  it('prime at 28: paid once, in the offseason after it ends; flagged ended', () => {
    const { l, p } = ended(28)
    ageCareerPlayer(l, p, new Rng({ s: 1 }))
    const hit = l.career!.growth.filter((g) => g.source === 'prime ended').reduce((s, g) => s - g.delta, 0)
    expect(hit).toBeGreaterThanOrEqual(4 * 20)
    expect(l.career!.prime!.ended).toBe(true)
    const before = lostSum(p)
    ageCareerPlayer(l, p, new Rng({ s: 2 }))
    expect(l.career!.growth.filter((g) => g.source === 'prime ended').reduce((s, g) => s - g.delta, 0)).toBe(hit)
    expect(lostSum(p)).toBeGreaterThan(before - 1)
    for (const k of RATING_KEYS) expect(p.ratings[k]).toBeGreaterThanOrEqual(CAREER_FLOOR)
  })
  it('prime at 22: no exit hit', () => {
    const { l, p } = ended(22)
    ageCareerPlayer(l, p, new Rng({ s: 1 }))
    expect(l.career!.growth.some((g) => g.source === 'prime ended')).toBe(false)
    expect(l.career!.prime!.ended).toBe(true)
  })
  it('no hit before the prime is over', () => {
    const { l, p } = ended(28)
    l.career!.prime!.endSeason = l.season + 1
    ageCareerPlayer(l, p, new Rng({ s: 1 }))
    expect(l.career!.growth.some((g) => g.source === 'prime ended')).toBe(false)
  })
})
