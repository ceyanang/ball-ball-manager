import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { COMPACT_AFTER, compactRetired, compactableIds, retiredSeasonOf } from '../../src/engine/stats/compact'
import { playerSeasonStats, statKey } from '../../src/engine/stats/stats'
import { emptyTally, tallyKey } from '../../src/engine/badges/tally'
import type { League, StatLine } from '../../src/engine/types'

const line = (season: number, playerId: string, teamId: string, playoffs = false): StatLine => ({
  playerId, teamId, season, playoffs, gp: 70, gs: 60, min: 2000, pts: 1000 + season, oreb: 50, dreb: 200, ast: 300, stl: 60, blk: 20, tov: 100,
  pf: 120, fgm: 400, fga: 900, tpm: 100, tpa: 280, ftm: 100, fta: 130, pm: 10, dfga: 300, dfgm: 120, stops: 5, dPoss: 6, dOppPts: 7, dScPoss: 8,
})

/** A league where season 20 is running and the first few players retired at the given seasons. */
function world(): { l: League; ids: string[] } {
  const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'C' })
  l.season = 20
  const teams = Object.keys(l.teams)
  const ids = Object.keys(l.players).slice(0, 6)
  ids.forEach((id, i) => {
    const p = l.players[id]
    p.retired = true
    p.retiredSeason = 10 + i // 10, 11, 12, 13, 14, 15
    for (let s = 5; s <= 10 + i; s++) {
      const team = s < 8 ? teams[1] : teams[2]
      l.statLines[statKey(s, false, id, team)] = line(s, id, team)
      l.badgeTally[tallyKey(s, false, id)] = emptyTally(s, false, id)
    }
    l.statLines[statKey(9, true, id, teams[2])] = line(9, id, teams[2], true)
  })
  return { l, ids }
}

describe('compacting retired players', () => {
  it('infers the retirement season on saves that never stored it', () => {
    const { l, ids } = world()
    const p = l.players[ids[0]]
    delete p.retiredSeason
    p.ratingHistory = [{ season: 9, ovr: 60 }, { season: 11, ovr: 58 }]
    expect(retiredSeasonOf(p)).toBe(10)
  })

  it('folds a retiree\'s lines into one per team and keeps every total', () => {
    const { l, ids } = world()
    const id = ids[0]
    const before = Object.values(l.statLines).filter((s) => s.playerId === id && !s.playoffs)
    const sum = (k: keyof StatLine) => before.reduce((a, s) => a + (s[k] as number), 0)
    expect(compactRetired(l)).toBeGreaterThan(0)
    const after = Object.values(l.statLines).filter((s) => s.playerId === id && !s.playoffs)
    expect(after).toHaveLength(2) // two teams
    for (const k of ['gp', 'gs', 'pts', 'fga', 'dfga', 'stops', 'dScPoss'] as const) expect(after.reduce((a, s) => a + (s[k] as number), 0)).toBe(sum(k))
    const [a, b] = after.sort((x, y) => x.season - y.season)
    expect(a.span).toEqual({ from: 5, to: 7, seasons: 3 })
    expect(b.span).toEqual({ from: 8, to: 10, seasons: 3 })
    expect(a.season).toBe(7)
    // The season lookup the player page uses finds the folded line under its last season.
    expect(playerSeasonStats(l, id, 7, false)!.span).toEqual({ from: 5, to: 7, seasons: 3 })
    // Playoffs have a single line, so it is left as it was.
    expect(Object.values(l.statLines).filter((s) => s.playerId === id && s.playoffs)).toHaveLength(1)
  })

  it('drops badge tallies of compacted players only', () => {
    const { l } = world()
    compactRetired(l)
    const eligible = compactableIds(l)
    expect(Object.values(l.badgeTally).some((t) => eligible.has(t.playerId))).toBe(false)
  })

  it('waits two seasons after retirement', () => {
    const { l, ids } = world()
    l.season = 10 + COMPACT_AFTER // ids[0] retired in 10: due now; ids[1] (11) is not
    const due = compactableIds(l)
    expect(due.has(ids[0])).toBe(true)
    expect(due.has(ids[1])).toBe(false)
    l.season = 10 + COMPACT_AFTER - 1
    expect(compactableIds(l).has(ids[0])).toBe(false)
  })

  it('never touches Hall of Famers, record holders, jersey honorees, favorites or active players', () => {
    const { l, ids } = world()
    const teams = Object.keys(l.teams)
    l.hof.push({ playerId: ids[0], season: 10, score: 99 })
    l.records.league.career.pts = { value: 1, playerId: ids[1], teamId: teams[2], season: 11, prev: null }
    l.records.teams[teams[2]] = { game: {}, season: { ast: { value: 2, playerId: ids[5], teamId: teams[2], season: 15, prev: { value: 1, playerId: ids[2], teamId: teams[2], season: 12 } } }, career: {} }
    l.retiredJerseys.push({ teamId: teams[2], playerId: ids[3], number: 1, season: 13, seasons: 5, titles: 1, score: 50, door: 'star' })
    l.favoritePlayerIds.push(ids[4])
    const active = Object.keys(l.players)[10]
    l.statLines[statKey(3, false, active, teams[0])] = line(3, active, teams[0])
    l.statLines[statKey(4, false, active, teams[0])] = line(4, active, teams[0])
    const kept = Object.keys(l.statLines).length
    compactRetired(l)
    expect(Object.keys(l.statLines)).toHaveLength(kept - (0)) // nobody was due
    expect(compactableIds(l).size).toBe(0)
    expect(l.statLines[statKey(4, false, active, teams[0])].span).toBeUndefined()
  })

  it('is idempotent', () => {
    const { l } = world()
    compactRetired(l)
    const once = JSON.stringify(l.statLines)
    expect(compactRetired(l)).toBe(0)
    expect(JSON.stringify(l.statLines)).toBe(once)
  })
})
