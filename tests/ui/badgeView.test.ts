import { describe, expect, it } from 'vitest'
import { badgeWhy, topBadges, zoneSplits } from '../../src/ui/badgeView'
import { createLeague } from '../../src/engine/league/create'
import { simDays } from '../../src/engine/season/advance'

describe('badge view helpers', () => {
  it('topBadges sorts by tier, then catalog order', () => {
    expect(topBadges({ held: { clamps: 2, deadeye: 3, acrobat: 2, ftAce: 1 } })).toEqual([
      { id: 'deadeye', tier: 3 }, { id: 'acrobat', tier: 2 }, { id: 'clamps', tier: 2 },
    ])
  })
  it('zone splits on a league with no tallies are zeros with no percentages', () => {
    const l = createLeague({ seed: 2, userTeamIndex: 0, name: 'U' })
    const id = Object.keys(l.players)[0]
    const s = zoneSplits(l, id, l.season, false)
    expect(s.zones).toHaveLength(7)
    for (const z of s.zones) expect(z).toMatchObject({ fgm: 0, fga: 0, pct: null, astPct: null })
    expect(s.clutch.pct).toBeNull()
    expect(badgeWhy(l, l.players[id], 'deadeye')).toBe('College reputation')
  })
  it('career splits add up the seasons', () => {
    const l = simDays(createLeague({ seed: 2, userTeamIndex: 0, name: 'U' }), 8)
    const id = Object.values(l.badgeTally)[0].playerId
    // A second, synthetic season for the same player.
    const k = `${l.season - 1}:r:${id}`
    l.badgeTally[k] = structuredClone(l.badgeTally[`${l.season}:r:${id}`])
    l.badgeTally[k].season = l.season - 1
    const one = zoneSplits(l, id, l.season, false), car = zoneSplits(l, id, 'career', false)
    one.zones.forEach((z, i) => { expect(car.zones[i].fga).toBe(2 * z.fga); expect(car.zones[i].fgm).toBe(2 * z.fgm) })
  })
})

describe('team shot zones', () => {
  it('sums the roster season tallies', async () => {
    const { teamZoneSplits } = await import('../../src/ui/badgeView')
    const l = simDays(createLeague({ seed: 2, userTeamIndex: 0, name: 'U' }), 6)
    const s = teamZoneSplits(l, l.userTeamId, l.season)
    const fga = Object.values(l.statLines).filter((x) => x.teamId === l.userTeamId && x.season === l.season && !x.playoffs).reduce((a, x) => a + x.fga, 0)
    expect(s.zones.reduce((a, z) => a + z.fga, 0)).toBe(fga)
  })
})
