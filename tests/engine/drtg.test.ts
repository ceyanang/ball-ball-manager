import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { drtgOf, gameDefParts, teamDrtg } from '../../src/engine/stats/drtg'
import { addBoxToStatLines, leaders, playerSeasonStats } from '../../src/engine/stats/stats'
import { migrateLeague } from '../../src/save/migrate'
import type { BoxLine, GameResult, League } from '../../src/engine/types'

function played(n: number): League {
  const l = createLeague({ seed: 21, userTeamIndex: 0, name: 'D' })
  const rng = Rng.fromSeed(21)
  for (const g of l.games.slice(0, n)) {
    g.result = simGame(l.teams[g.homeId], l.teams[g.awayId], l.players, l.coaches, rng)
    addBoxToStatLines(l.statLines, g)
  }
  return l
}

const line = (playerId: string, teamId: string, o: Partial<BoxLine>): BoxLine => ({
  playerId, teamId, gs: true, min: 0, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
  fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0, ...o,
})

describe('defensive rating (Oliver / Basketball-Reference)', () => {
  it('matches a hand-worked game', () => {
    // Team A: one player plays all 240 min. Opponent B: 40-90 FG, 15-20 FT, 10 OREB, 12 TOV, 95 pts.
    const a = line('a', 'A', { min: 240, dreb: 35, stl: 8, blk: 5, pf: 20, oreb: 9, fga: 85, fgm: 38, fta: 25, ftm: 20, tov: 14, pts: 100 })
    const b = line('b', 'B', { min: 240, oreb: 10, dreb: 36, tov: 12, fga: 90, fgm: 40, fta: 20, ftm: 15, pf: 22, pts: 95 })
    const res = { box: [a, b] } as GameResult
    const d = gameDefParts(res).a
    const dor = 10 / (10 + 35), dfg = 40 / 90
    const fmwt = (dfg * (1 - dor)) / (dfg * (1 - dor) + (1 - dfg) * dor)
    const stops1 = 8 + 5 * fmwt * (1 - 1.07 * dor) + 35 * (1 - fmwt)
    const stops2 = ((90 - 40 - 5) / 240 * fmwt * (1 - 1.07 * dor) + (12 - 8) / 240) * 240 + 1 * 0.4 * 20 * (1 - 15 / 20) ** 2
    const possA = 85 + 0.4 * 25 - 1.07 * (9 / (9 + 36)) * (85 - 38) + 14
    const possB = 90 + 0.4 * 20 - 1.07 * dor * (90 - 40) + 12
    const poss = 0.5 * (possA + possB)
    expect(d.stops).toBeCloseTo(stops1 + stops2, 9)
    expect(d.dPoss).toBeCloseTo(poss, 9)
    const team = (100 * 95) / poss
    const scPoss = 40 + (1 - (1 - 15 / 20) ** 2) * 20 * 0.4
    const expected = team + 0.2 * (100 * (95 / scPoss) * (1 - (stops1 + stops2) / poss) - team)
    expect(drtgOf(d)).toBeCloseTo(expected, 9)
    expect(teamDrtg([res], 'A')).toBeCloseTo(team, 9)
  })

  it('lands in an NBA-like range and tracks the team defense', () => {
    const l = played(150)
    const rated = Object.values(l.players)
      .map((p) => playerSeasonStats(l, p.id, 1, false))
      .filter((s): s is NonNullable<typeof s> => !!s && s.min >= 200)
    expect(rated.length).toBeGreaterThan(100)
    const vals = rated.map((s) => drtgOf(s)!)
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length
    expect(avg).toBeGreaterThan(85)
    expect(avg).toBeLessThan(135)
    // Minutes-weighted player DRtg sits near the team figure (DRtg is ~80% team).
    const results = l.games.slice(0, 150).map((g) => g.result!)
    const teamId = rated[0].teamId
    const mates = rated.filter((s) => s.teamId === teamId)
    const w = mates.reduce((a, s) => a + s.min, 0)
    const weighted = mates.reduce((a, s) => a + drtgOf(s)! * s.min, 0) / w
    expect(Math.abs(weighted - teamDrtg(results, teamId)!)).toBeLessThan(6)
  })

  it('more stops means a better (lower) rating', () => {
    const l = played(1)
    const parts = gameDefParts(l.games[0].result!)
    const [id, d] = Object.entries(parts).find(([, x]) => x.dPoss > 5)!
    expect(id).toBeTruthy()
    expect(drtgOf({ ...d, stops: d.stops + 3 })!).toBeLessThan(drtgOf(d)!)
  })

  it('season parts are the sum of game parts, and there is nothing to rate with no data', () => {
    const l = played(40)
    const id = l.games[0].result!.box.find((b) => b.min > 20)!.playerId
    let stops = 0
    for (const g of l.games.slice(0, 40)) stops += gameDefParts(g.result!)[id]?.stops ?? 0
    expect(playerSeasonStats(l, id, 1, false)!.stops).toBeCloseTo(stops, 9)
    expect(drtgOf({})).toBeNull()
  })

  it('leaders sort lowest first and need real minutes', () => {
    const l = played(150)
    const top = leaders(l, 1, 'drtg', 10)
    expect(top.length).toBeGreaterThan(0)
    for (let i = 1; i < top.length; i++) expect(top[i].value).toBeGreaterThanOrEqual(top[i - 1].value)
    for (const t of top) {
      const s = playerSeasonStats(l, t.playerId, 1, false)!
      expect(s.min / s.gp).toBeGreaterThanOrEqual(18)
    }
  })

  it('v17 saves backfill DRtg from kept box scores', () => {
    const l = played(30)
    const want = Object.fromEntries(Object.entries(l.statLines).map(([k, s]) => [k, drtgOf(s)]))
    const raw = JSON.parse(JSON.stringify(l))
    raw.version = 17
    for (const s of Object.values(raw.statLines) as Record<string, unknown>[]) for (const k of ['stops', 'dPoss', 'dOppPts', 'dScPoss']) delete s[k]
    const m = migrateLeague(raw)
    expect(m.version).toBe(20)
    for (const [k, s] of Object.entries(m.statLines)) expect(drtgOf(s)).toBeCloseTo(want[k]!, 9)
  })
})
