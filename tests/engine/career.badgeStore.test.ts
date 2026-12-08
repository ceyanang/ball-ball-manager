import { describe, expect, it } from 'vitest'
import { badgeBudget, MAX_BADGES, pointsUsed } from '../../src/engine/badges/budget'
import { BADGE_IDS } from '../../src/engine/badges/catalog'
import { badgesOf } from '../../src/engine/badges/seed'
import { judgeOffseason } from '../../src/engine/badges/judge'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { badgeOffer, badgeStepPrice, badgeTierPrice, buyBadge } from '../../src/engine/career/badgeStore'
import { ovrOf } from '../../src/engine/career/careerOvr'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'

const t = BUILD_TEMPLATES[1]
function active(seed = 5): League {
  const l = createCareerLeague({ seed, name: 'G', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  return l
}
const me = (l: League) => l.players[l.career!.playerId]
/** Room for every tier: a 99 has 40 badge points. */
const star = (l: League) => { const p = me(l); for (const k of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) p.ratings[k] = 99; p.badges = { held: {} } }

describe('badge store prices', () => {
  it('Bronze 30, Silver 60, Gold 120, HoF 240; upgrades pay the difference', () => {
    expect([1, 2, 3, 4].map((x) => badgeTierPrice(x as 1 | 2 | 3 | 4))).toEqual([30, 60, 120, 240])
    expect(badgeStepPrice(0, 1) + badgeStepPrice(1, 2) + badgeStepPrice(2, 3) + badgeStepPrice(3, 4)).toBe(240)
  })
})

describe('buying badges', () => {
  it('climbs one tier at a time, spending SP, up to Hall of Fame', () => {
    const l = active()
    star(l)
    l.career!.sp = 300
    for (const tier of [1, 2, 3, 4] as const) {
      const r = buyBadge(l, 'deadeye')
      expect(r.tier).toBe(tier)
      expect(badgesOf(me(l)).held.deadeye).toBe(tier)
    }
    expect(l.career!.sp).toBe(60)
    expect(l.career!.badgeSpSpent).toBe(240)
    expect(badgeOffer(l, 'deadeye').ok).toBe(false)
  })

  it('refuses without enough SP, and changes nothing', () => {
    const l = active()
    star(l)
    l.career!.sp = 29
    const o = badgeOffer(l, 'clamps')
    expect(o.ok).toBe(false)
    expect(() => buyBadge(l, 'clamps')).toThrow(/30 SP/)
    expect(l.career!.sp).toBe(29)
    expect(badgesOf(me(l)).held.clamps).toBeUndefined()
  })

  it('keeps the OVR badge budget and the 8-badge cap', () => {
    const l = active()
    const p = me(l)
    l.career!.sp = 10_000
    // Fill his budget with Bronzes, then nothing more fits.
    for (const id of BADGE_IDS) if (badgeOffer(l, id).ok && badgeOffer(l, id).from === 0) buyBadge(l, id)
    const b = badgesOf(p)
    expect(pointsUsed(b)).toBeLessThanOrEqual(badgeBudget(ovrOf(p)))
    expect(Object.keys(b.held).length).toBeLessThanOrEqual(MAX_BADGES)
    const open = BADGE_IDS.find((id) => !b.held[id])!
    expect(badgeOffer(l, open).ok).toBe(false)
  })

  it('natural earning still runs and never takes a bought badge away', () => {
    const l = active()
    star(l)
    l.career!.sp = 240
    buyBadge(l, 'ftAce'); buyBadge(l, 'ftAce'); buyBadge(l, 'ftAce')
    judgeOffseason(l)
    expect(badgesOf(me(l)).held.ftAce).toBeGreaterThanOrEqual(3)
  })

  it('a finished career cannot shop', () => {
    const l = active()
    star(l)
    l.career!.sp = 100
    l.career!.status = 'retired' as never
    expect(badgeOffer(l, 'dimer').ok).toBe(false)
  })
})
