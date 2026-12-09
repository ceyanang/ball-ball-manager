import { describe, expect, it } from 'vitest'
import { assignMatchups, helpFor, helpNeighbours, type Body } from '../../src/engine/sim/matchups'
import { courtSlots } from '../../src/engine/sim/rotation'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { gameLineup } from '../../src/engine/sim/rotation'
import { playerSeasonStats, addBoxToStatLines, oppFgPct } from '../../src/engine/stats/stats'

const lineup = (h: number[]): Body[] => h.map((height, slot) => ({ slot, height }))

describe('matchup defense', () => {
  it('normal lineups guard position for position', () => {
    expect(assignMatchups(lineup([75, 77, 79, 81, 84]), lineup([74, 78, 80, 81, 83]))).toEqual([0, 1, 2, 3, 4])
  })
  it('a big height mismatch flips the matchup to similar heights', () => {
    // Their PG is a 6'9" point forward, their SF a 6'3" guard: our SF (6'8") takes the PG, our PG (6'2") the SF.
    const m = assignMatchups(lineup([81, 77, 75, 81, 84]), lineup([74, 77, 80, 81, 84]))
    expect(m[0]).toBe(2)
    expect(m[2]).toBe(0)
  })
  it('neighbours are adjacent slots or similar heights', () => {
    const nb = helpNeighbours(lineup([74, 77, 80, 81, 84]))
    expect(nb[0]).toEqual([1])
    expect(nb[2].sort()).toEqual([1, 3])
    expect(nb[3].sort()).toEqual([2, 4])
  })
  it('a smart, better neighbour covers a weak defender; a poor one does not', () => {
    const nb = [[1], [0]]
    const covered = helpFor(0, [50, 90], [70, 95], nb)
    const exposed = helpFor(0, [50, 55], [70, 45], nb)
    expect(covered).toBeGreaterThan(5)
    expect(exposed).toBeLessThan(0)
  })
  it('courtSlots reads the starters\' set order and re-slots other groups by position', () => {
    const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'T' })
    const t = Object.values(l.teams)[0]
    const lu = gameLineup(t, l.players)
    expect(courtSlots([...lu.starters].reverse(), lu.starters, l.players)).toEqual([4, 3, 2, 1, 0])
    const group = [lu.bench[0], ...lu.starters.slice(1)]
    expect([...courtSlots(group, lu.starters, l.players)].sort()).toEqual([0, 1, 2, 3, 4])
  })
  it('every field goal is credited to one defender, and oFG% sums into season lines', () => {
    const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'T' })
    const [a, b] = Object.values(l.teams)
    const r = simGame(a, b, l.players, l.coaches, Rng.fromSeed(9))
    for (const team of [a.id, b.id]) {
      const mine = r.box.filter((x) => x.teamId === team)
      const theirs = r.box.filter((x) => x.teamId !== team)
      expect(mine.reduce((s, x) => s + (x.dfga ?? 0), 0)).toBe(theirs.reduce((s, x) => s + x.fga, 0))
      expect(mine.reduce((s, x) => s + (x.dfgm ?? 0), 0)).toBe(theirs.reduce((s, x) => s + x.fgm, 0))
    }
    const lines = {}
    addBoxToStatLines(lines, { id: 'g', season: 1, playoff: null, result: r } as never)
    const pid = r.box.find((x) => (x.dfga ?? 0) > 0)!.playerId
    const s = playerSeasonStats({ ...l, statLines: lines }, pid, 1, false)!
    expect(oppFgPct(s)).not.toBeNull()
  })
  it('a lockdown defender holds the man he guards clearly below a sieve', () => {
    const l = createLeague({ seed: 11, userTeamIndex: 0, name: 'S' })
    const ids = Object.keys(l.teams)
    const A = l.teams[ids[0]], B = l.teams[ids[1]]
    const stop = gameLineup(A, l.players).starters[2]
    const star = gameLineup(B, l.players).starters[2]
    const fg = (v: number) => {
      const players = { ...l.players, [stop]: { ...l.players[stop], ratings: { ...l.players[stop].ratings, perimeterDefense: v, interiorDefense: v, helpDefenseIQ: v, agility: v } } }
      let m = 0, a = 0
      // 900 games: the gap (~4.5 points) needs the sample; at 300 a reading can dip under 3 by chance.
      for (let s = 1; s <= 900; s++) {
        const b = simGame(A, B, players, l.coaches, Rng.fromSeed(s)).box.find((x) => x.playerId === star)!
        m += b.fgm; a += b.fga
      }
      return m / a
    }
    expect(fg(40) - fg(99)).toBeGreaterThan(0.03)
  })
})
