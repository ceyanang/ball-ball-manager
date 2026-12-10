import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { applyLoss, declineLoss } from '../../src/engine/career/decline'
import { CAREER_FLOOR } from '../../src/engine/career/careerOvr'
import { groupRoom, TRAINING_GROUPS } from '../../src/engine/career/training'
import { RATING_KEYS } from '../../src/engine/player/ratings'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'

const t = BUILD_TEMPLATES[0]
export function active(seed = 5): League {
  const l = createCareerLeague({ seed, name: 'G', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  return l
}
const me = (l: League) => l.players[l.career!.playerId]

describe('age decline', () => {
  it('nothing through 29', () => {
    for (const k of RATING_KEYS) expect(declineLoss(29, k, 50)).toBe(0)
  })
  it('athletic faster, durability 70+ slower', () => {
    expect(declineLoss(34, 'speed', 50)).toBeGreaterThan(declineLoss(34, 'closeShot', 50))
    expect(declineLoss(34, 'closeShot', 80)).toBeLessThan(declineLoss(34, 'closeShot', 50))
    expect(declineLoss(34, 'closeShot', 69)).toBe(declineLoss(34, 'closeShot', 50))
  })
  it('applyLoss lowers rating and ceiling alike, records it, and adds no room', () => {
    const l = active(), p = me(l)
    p.ratings.threePointShot = p.careerBuild!.max.threePointShot
    const g = TRAINING_GROUPS.find((x) => x.id === 'shooting')!
    const room = groupRoom(p, g), r0 = p.ratings.threePointShot, m0 = p.careerBuild!.max.threePointShot
    applyLoss(l, p, 'threePointShot', 4, 'aging')
    expect(p.ratings.threePointShot).toBe(r0 - 4)
    expect(p.careerBuild!.max.threePointShot).toBe(m0 - 4)
    expect(p.careerBuild!.lost!.threePointShot).toBe(4)
    expect(groupRoom(p, g)).toBe(room)
  })
  it('never below the floor', () => {
    const l = active(), p = me(l)
    p.ratings.block = CAREER_FLOOR + 1
    p.careerBuild!.max.block = CAREER_FLOOR + 2
    applyLoss(l, p, 'block', 10, 'aging')
    expect(p.ratings.block).toBeGreaterThanOrEqual(CAREER_FLOOR)
    expect(p.careerBuild!.max.block).toBe(CAREER_FLOOR)
    expect(p.ratings.block).toBeLessThanOrEqual(p.careerBuild!.max.block)
  })
})

import { ageCareerPlayer } from '../../src/engine/career/growth'
import { ovrOf } from '../../src/engine/career/careerOvr'

function maxed(dur: number) {
  const l = active(), p = me(l)
  p.careerBuild!.max.overallDurability = dur
  p.ratings = { ...p.careerBuild!.max }
  p.age = 29
  return { l, p }
}
function ageTo(l: League, p: ReturnType<typeof me>, age: number, seed = 3): Record<number, number> {
  const out: Record<number, number> = { [p.age]: ovrOf(p) }
  const rng = new Rng({ s: seed })
  while (p.age < age) {
    p.age++
    ageCareerPlayer(l, p, rng)
    p.ratings = { ...p.careerBuild!.max } // he re-trains everything he can
    out[p.age] = ovrOf(p)
  }
  return out
}

describe('OVR and the decline curve', () => {
  it('lost points lower his OVR even when he is at his (lowered) max', () => {
    const { l, p } = maxed(50)
    expect(ovrOf(p)).toBe(99)
    for (const k of RATING_KEYS) if (k !== 'intangibles') applyLoss(l, p, k, 3, 'aging')
    expect(ovrOf(p)).toBeLessThan(99)
  })
  it('a 99 is about 89 at 36', () => {
    const avg = (age: number) => { let s = 0; for (let i = 1; i <= 8; i++) { const { l, p } = maxed(50); s += ageTo(l, p, 36, i)[age] } return s / 8 }
    expect(avg(30)).toBeGreaterThanOrEqual(97)
    expect(avg(36)).toBeGreaterThanOrEqual(88)
    expect(avg(36)).toBeLessThanOrEqual(90)
  })
  it('durability 85 ages better than 50', () => {
    const a = maxed(50), b = maxed(85)
    expect(ageTo(b.l, b.p, 36)[36]).toBeGreaterThan(ageTo(a.l, a.p, 36)[36])
  })
})

import { buyTraining, canTrain, TRAINING_TIERS } from '../../src/engine/career/training'
import { badgeBudget } from '../../src/engine/badges/budget'
import { scoutedPot } from '../../src/engine/career/scouting'

describe('ceilings cap everything he can buy', () => {
  it('training stops at the lowered ceiling and never passes it', () => {
    const { l, p } = maxed(50)
    l.career!.sp = 10_000
    for (const k of RATING_KEYS) if (k !== 'intangibles') applyLoss(l, p, k, 3, 'aging')
    expect(canTrain(l, 'shooting', TRAINING_TIERS[0])).toEqual({ ok: false, reason: 'Shooting is maxed out.' })
    p.ratings.threePointShot -= 2
    buyTraining(l, 'shooting', TRAINING_TIERS[0]); buyTraining(l, 'shooting', TRAINING_TIERS[0])
    expect(canTrain(l, 'shooting', TRAINING_TIERS[0]).ok).toBe(false)
    for (const k of RATING_KEYS) expect(p.ratings[k]).toBeLessThanOrEqual(p.careerBuild!.max[k])
  })
  it('a lower OVR shrinks the badge budget; scouting reads POT past 30', () => {
    const { l, p } = maxed(50)
    const before = badgeBudget(ovrOf(p))
    p.age = 36
    ageTo(l, p, 36)
    for (let a = 30; a <= 36; a++) { p.age = a; ageCareerPlayer(l, p, new Rng({ s: a })) }
    expect(badgeBudget(ovrOf(p))).toBeLessThan(before)
    expect(scoutedPot(l, p)).toBe(p.pot)
  })
})
