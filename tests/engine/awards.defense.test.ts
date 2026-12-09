import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { awardPoints, defenseValue, mvpScore, teamsOfFive, type Cand } from '../../src/engine/stories/awards'
import type { Player, Position, Ratings, SeasonAwards, StatLine } from '../../src/engine/types'

const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'A' })
const template = Object.values(l.players)[0]

function cand(id: string, pos: Position, gsPg: number, d: { stl: number; blk: number; dreb: number; def: number; dfga?: number; dfgm?: number }): Cand {
  const ratings: Ratings = { ...template.ratings, perimeterDefense: d.def, interiorDefense: d.def, helpDefenseIQ: d.def }
  const p: Player = { ...template, id, pos, ratings }
  const gp = 70
  const s = { playerId: id, teamId: 't', season: 1, playoffs: false, gp, gs: gp, min: 34 * gp, pts: 0, oreb: 0, dreb: d.dreb * gp, ast: 0, stl: d.stl * gp, blk: d.blk * gp, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, ...(d.dfga !== undefined ? { dfga: d.dfga * gp, dfgm: (d.dfgm ?? 0) * gp } : {}) } as unknown as StatLine
  return { p, s, teamId: 't', gsPg, avail: 1, pct: 0.6 }
}

const STOPPER = { stl: 1.8, blk: 0.9, dreb: 5.5, def: 90, dfga: 11, dfgm: 4.4 }
const AVERAGE = { stl: 1.0, blk: 0.5, dreb: 4.5, def: 75, dfga: 10, dfgm: 4.6 }
const SIEVE = { stl: 0.6, blk: 0.2, dreb: 3.5, def: 58, dfga: 10, dfgm: 5.2 }

describe('defense counts for MVP and All-League', () => {
  it('with equal offense, the better defender wins MVP', () => {
    expect(mvpScore(cand('a', 'SF', 26, STOPPER))).toBeGreaterThan(mvpScore(cand('b', 'SF', 26, SIEVE)))
  })

  it('a lopsided scorer with a poor defense loses 1st-team All-League to a near-equal two-way peer', () => {
    const scorer = cand('scorer', 'SG', 25, SIEVE), twoWay = cand('two', 'SG', 24, STOPPER)
    const others = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8'].map((id, i) => cand(id, (['PG', 'SF', 'SF', 'C', 'PG', 'PF', 'PF', 'C'] as Position[])[i], 30 - i, AVERAGE))
    const teams = teamsOfFive([scorer, twoWay, ...others], mvpScore, 3)
    const first = teams[0]
    expect(first).toContain('two')
    expect(first).not.toContain('scorer')
  })

  it('a clearly better offensive superstar still wins MVP over a good two-way player', () => {
    expect(mvpScore(cand('star', 'PG', 33, SIEVE))).toBeGreaterThan(mvpScore(cand('two', 'SF', 25, STOPPER)))
  })

  it('old seasons without contested-shot data score finitely', () => {
    const c = cand('old', 'C', 20, { stl: 1, blk: 2, dreb: 9, def: 85 })
    expect(Number.isFinite(defenseValue(c))).toBe(true)
    expect(Number.isFinite(mvpScore(c))).toBe(true)
  })

  it('fewer qualified players than award slots does not throw', () => {
    const teams = teamsOfFive([cand('a', 'PG', 20, AVERAGE), cand('b', 'C', 18, AVERAGE)], mvpScore, 3)
    expect(teams.flat().sort()).toEqual(['a', 'b'])
  })
})

describe('defense counts for career score', () => {
  it('DPOY and All-Defense are worth more than before (2 and 0.5)', () => {
    const a = { season: 1, championId: null, championRoster: [], mvp: null, dpoy: 'p', roy: null, smoy: null, mip: null, coy: null, finalsMvp: null, allLeague: [], allDefense: [['q']], allRookie: [] } as unknown as SeasonAwards
    expect(awardPoints(a, 'p')).toBeGreaterThan(2)
    expect(awardPoints(a, 'q')).toBeGreaterThan(0.5)
  })
})

describe('defense value does not read shot mix as defense', () => {
  it('a center and a guard with the same box and ratings score the same, though bigs contest higher-percentage shots', () => {
    // Typical oFG%: bigs ~50% (rim shots), guards ~39% (threes). That is the shot mix, not who defends better.
    const big = cand('c', 'C', 20, { ...AVERAGE, dfga: 10, dfgm: 5.0 })
    const guard = cand('g', 'PG', 20, { ...AVERAGE, dfga: 10, dfgm: 3.9 })
    expect(defenseValue(big)).toBeCloseTo(defenseValue(guard), 6)
  })
})
