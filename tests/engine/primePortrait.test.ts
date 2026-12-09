import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { statKey } from '../../src/engine/stats/stats'
import { primePortrait } from '../../src/engine/stories/primePortrait'
import type { SeasonAwards, StatLine } from '../../src/engine/types'

const line = (season: number, teamId: string, playerId: string, ppg: number): StatLine => ({
  playerId, teamId, season, playoffs: false, gp: 70, gs: 70, min: 2100, pts: ppg * 70, oreb: 0, dreb: 0, ast: 0,
  stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0,
})

describe('primePortrait', () => {
  it('picks the peak-OVR season (stat line breaks ties) and the team with the titles', () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'P' })
    const [a, b] = Object.keys(l.teams)
    const p = Object.values(l.players)[0]
    p.retired = true; p.teamId = null; p.age = 36; p.jersey = 23
    p.ratingHistory = [{ season: 1, ovr: 80 }, { season: 2, ovr: 95 }, { season: 3, ovr: 95 }, { season: 4, ovr: 85 }, { season: 5, ovr: 70 }]
    for (let s = 1; s <= 5; s++) l.statLines[statKey(s, false, p.id, s <= 3 ? a : b)] = line(s, s <= 3 ? a : b, p.id, s === 3 ? 34 : 25)
    l.awards.push({ season: 2, championId: a, championRoster: [p.id], mvp: null, finalsMvp: null, dpoy: null, roy: null, allLeague: [], allDefense: [], allRookie: [] } as unknown as SeasonAwards)
    expect(primePortrait(l, p.id)).toEqual({ season: 3, age: 34, teamId: a, jersey: 23 })
  })
})
