import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { badgesOf, seedBadges } from '../../src/engine/badges/seed'
import { badgeBudget, badgeCount, pointsUsed } from '../../src/engine/badges/budget'
import { BADGES } from '../../src/engine/badges/catalog'
import { ovrOf } from '../../src/engine/career/careerOvr'
import type { Player } from '../../src/engine/types'

describe('badge seeding from ratings', () => {
  const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'S' })
  const ps = Object.values(l.players)

  it('is deterministic (and survives a JSON round trip)', () => {
    for (const p of ps.slice(0, 40)) {
      expect(seedBadges(p)).toEqual(seedBadges(p))
      expect(seedBadges(JSON.parse(JSON.stringify(p)))).toEqual(seedBadges(p))
    }
  })

  it('a 92 OVR shooter gets a Gold shooting badge; a 62 OVR player holds at most 4 points', () => {
    const base = ps.find((p) => p.pos === 'SG')!
    const shooter: Player = { ...base, id: 'shooter', playStyle: 'offense', ratings: { ...base.ratings, threePointShot: 99, shotIQ: 97, offensiveConsistency: 96, midRangeShot: 95, ballHandle: 90, freeThrow: 95 } }
    for (const k of Object.keys(shooter.ratings) as (keyof Player['ratings'])[]) if (shooter.ratings[k] < 80) shooter.ratings[k] = 80
    expect(ovrOf(shooter)).toBeGreaterThanOrEqual(88)
    const b = seedBadges(shooter)
    expect(Object.entries(b.held).some(([id, t]) => BADGES[id as keyof typeof BADGES].group === 'shooting' && t! >= 3)).toBe(true)
    const low = ps.filter((p) => ovrOf(p) <= 62)
    expect(low.length).toBeGreaterThan(0)
    for (const p of low) expect(pointsUsed(seedBadges(p))).toBeLessThanOrEqual(4)
  })

  it('matches the league shape targets', () => {
    const rostered = ps.filter((p) => p.teamId)
    const mid = rostered.filter((p) => ovrOf(p) >= 75 && ovrOf(p) <= 82)
    const mean = mid.reduce((s, p) => s + badgeCount(seedBadges(p)), 0) / mid.length
    expect(mean).toBeGreaterThanOrEqual(4)
    expect(mean).toBeLessThanOrEqual(6)
    const hof = rostered.filter((p) => Object.values(seedBadges(p).held).includes(4)).length / rostered.length
    expect(hof).toBeGreaterThanOrEqual(0.01)
    expect(hof).toBeLessThanOrEqual(0.05)
  })

  it('never exceeds 8 badges or the budget', () => {
    for (const p of ps) {
      const b = seedBadges(p)
      expect(badgeCount(b)).toBeLessThanOrEqual(8)
      expect(pointsUsed(b)).toBeLessThanOrEqual(badgeBudget(ovrOf(p)))
    }
  })

  it('draws nothing from the league Rng', () => {
    const before = { ...l.rng }
    for (const p of ps) seedBadges(p)
    expect(l.rng).toEqual(before)
  })

  it('badgesOf reads stored badges first', () => {
    const p = { ...ps[0], badges: { held: { ftAce: 2 as const } } }
    expect(badgesOf(p).held).toEqual({ ftAce: 2 })
    expect(badgesOf({ ...ps[0], badges: undefined })).toEqual(seedBadges(ps[0]))
  })
})

describe('seed edge cases', () => {
  const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'S' })
  it('retired players without stored badges show none', () => {
    const p = { ...Object.values(l.players)[0], badges: undefined, retired: true }
    expect(badgesOf(p).held).toEqual({})
  })
  it('a prospect reputation is budgeted on the scouted OVR', () => {
    const p = Object.values(l.players).find((x) => ovrOf(x) >= 85)!
    expect(pointsUsed(seedBadges(p, { ovr: 60, noise: 4 }))).toBeLessThanOrEqual(badgeBudget(60))
  })
})
