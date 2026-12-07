import { describe, expect, it } from 'vitest'
import { BADGE_IDS, BADGES } from '../../src/engine/badges/catalog'
import { badgeBudget, pointsUsed, tierCost } from '../../src/engine/badges/budget'

describe('badge catalog', () => {
  it('has 40 unique badges in four groups of at least 9', () => {
    expect(BADGE_IDS.length).toBe(40)
    expect(new Set(BADGE_IDS).size).toBe(40)
    expect(new Set(BADGE_IDS.map((id) => BADGES[id].name)).size).toBe(40)
    for (const g of ['finishing', 'shooting', 'playmaking', 'defense'] as const)
      expect(BADGE_IDS.filter((id) => BADGES[id].group === g).length).toBeGreaterThanOrEqual(9)
    for (const id of BADGE_IDS) {
      for (const v of [...Object.values(BADGES[id].leans.pos), ...Object.values(BADGES[id].leans.style)]) expect(v).toBeLessThanOrEqual(1.3)
      expect(BADGES[id].ratings.length).toBeGreaterThan(0)
    }
  })
})

describe('badge points', () => {
  it('tiers cost 1/2/4/8', () => {
    expect(([1, 2, 3, 4] as const).map(tierCost)).toEqual([1, 2, 4, 8])
  })
  it('budget follows the curve and never falls', () => {
    expect(badgeBudget(40)).toBe(2)
    expect(badgeBudget(60)).toBe(4)
    expect(badgeBudget(70)).toBe(8)
    expect(badgeBudget(80)).toBe(16)
    expect(badgeBudget(90)).toBe(28)
    expect(badgeBudget(99)).toBe(40)
    for (let o = 41; o <= 99; o++) expect(badgeBudget(o)).toBeGreaterThanOrEqual(badgeBudget(o - 1))
  })
  it('counts points used', () => {
    expect(pointsUsed({ held: { deadeye: 4, clamps: 2 } })).toBe(10)
  })
})
