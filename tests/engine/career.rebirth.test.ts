import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES, START_OVR } from '../../src/engine/career/build'
import { careerOvr } from '../../src/engine/career/careerOvr'
import { createCareerLeague } from '../../src/engine/career/create'
import { KARMA_MIN, KARMA_START_OVR, finishedCareerPeak, karmaOf, karmaStartOvr } from '../../src/engine/career/rebirth'
import { scoutedPot } from '../../src/engine/career/scouting'
import { TRAINING_TIERS, trainingCost } from '../../src/engine/career/training'
import { RATING_KEYS } from '../../src/engine/player/ratings'

const make = (t: (typeof BUILD_TEMPLATES)[number], karmaOvr?: number) =>
  createCareerLeague({ seed: 7, name: 'K', build: { max: t.max, pos: t.pos, first: 'Re', last: 'Born', heightIn: 78, karmaOvr } })
const me = (l: ReturnType<typeof make>) => l.players[l.career!.playerId]

describe('karma rebirth', () => {
  it('a 99 peak earns an 80 start; lower peaks still earn a boost, at least +KARMA_MIN', () => {
    expect(karmaStartOvr(99)).toBe(KARMA_START_OVR)
    expect(karmaStartOvr(98)).toBeLessThan(KARMA_START_OVR)
    expect(karmaStartOvr(68)).toBe(START_OVR + KARMA_MIN)
    expect(karmaStartOvr(40)).toBe(START_OVR + KARMA_MIN)
    const mid = karmaStartOvr(84)
    expect(mid).toBeGreaterThan(START_OVR + KARMA_MIN)
    expect(mid).toBeLessThan(KARMA_START_OVR)
    // more generous than a straight line for middling peaks, and never shrinking as the peak rises
    expect(karmaStartOvr(80) - START_OVR).toBeGreaterThan(Math.round((80 - START_OVR) * (KARMA_START_OVR - START_OVR) / (99 - START_OVR)))
    for (let p = 40; p < 99; p++) expect(karmaStartOvr(p + 1)).toBeGreaterThanOrEqual(karmaStartOvr(p))
  })

  it('every template reborn reads 80 on draft night, with stronger real ratings still under his maxes', () => {
    for (const t of BUILD_TEMPLATES) {
      const base = me(make(t)), reborn = me(make(t, 80))
      expect(careerOvr(base)).toBe(START_OVR)
      expect(careerOvr(reborn)).toBe(KARMA_START_OVR)
      expect(reborn.ratingHistory[0].ovr).toBe(KARMA_START_OVR)
      expect(karmaOf(reborn)).toBe(KARMA_START_OVR - START_OVR)
      for (const k of RATING_KEYS) {
        expect(reborn.ratings[k]).toBeGreaterThanOrEqual(base.ratings[k])
        expect(reborn.ratings[k]).toBeLessThanOrEqual(t.max[k])
      }
      expect(reborn.careerBuild!.max).toEqual(base.careerBuild!.max)
    }
  })

  it('caps the boost at 80 and ignores values at or below 68', () => {
    const t = BUILD_TEMPLATES[0]
    expect(careerOvr(me(make(t, 95)))).toBe(KARMA_START_OVR)
    expect(karmaOf(me(make(t, 60)))).toBe(0)
  })

  it('training stays at rookie prices for a reborn 80', () => {
    for (const t of BUILD_TEMPLATES) {
      const base = me(make(t)), reborn = me(make(t, 80))
      for (const tier of TRAINING_TIERS) expect(trainingCost(reborn, tier)).toBe(trainingCost(base, tier))
    }
  })

  it('scouts project from his boosted OVR, never below it', () => {
    const l = make(BUILD_TEMPLATES[0], 80)
    expect(scoutedPot(l, me(l))).toBeGreaterThanOrEqual(KARMA_START_OVR)
  })

  it('reads a finished career peak only once he has retired', () => {
    const l = make(BUILD_TEMPLATES[0])
    expect(finishedCareerPeak(l)).toBeNull()
    l.career!.status = 'retired'
    expect(finishedCareerPeak(l)).toBe(START_OVR)
  })
})
