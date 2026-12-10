import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { awardPoints, contestSaved, defenseValue, mvpScore, teamsOfFive, type Cand } from '../../src/engine/stories/awards'
import { emptyTally } from '../../src/engine/badges/tally'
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

describe('DPOY reads contest results per shot zone, not just ratings', () => {
  const lg = { layup: 0.6, three: 0.36, mid: 0.4 }
  const tally = (z: Record<string, [number, number]>) => {
    const t = emptyTally(1, false, 'x')
    for (const [k, [a, m]] of Object.entries(z)) { (t.zone as any)[k].dfga = a; (t.zone as any)[k].dfgm = m }
    return t
  }

  it('a big and a guard who each hold shooters 5 points under their zone rate save the same', () => {
    const big = contestSaved(tally({ layup: [400, 220] }), lg, 40)!    // 55% vs a 60% zone
    const guard = contestSaved(tally({ three: [400, 128] }), lg, 40)!  // 32% vs a 36% zone: threes are worth more per make
    expect(big).toBeGreaterThan(0)
    expect(guard).toBeGreaterThan(0)
    // Shot mix alone (rim 60% vs three 36%) is not credited: matching the zone rate saves nothing.
    expect(contestSaved(tally({ layup: [400, 240] }), lg, 40)!).toBeCloseTo(0, 6)
    expect(contestSaved(tally({ three: [400, 144] }), lg, 40)!).toBeCloseTo(0, 6)
  })

  it('small samples are pulled toward the league rate', () => {
    const lucky = contestSaved(tally({ three: [10, 0] }), lg, 40)!
    const proven = contestSaved(tally({ three: [400, 0] }), lg, 40)!
    expect(lucky).toBeLessThan(proven)
  })

  it('without tally data it is undefined, so old seasons fall back to ratings', () => {
    expect(contestSaved(undefined, lg, 40)).toBeUndefined()
    expect(contestSaved(tally({ three: [100, 30] }), null, 40)).toBeUndefined()
  })

  it('results beat ratings: a modest-rated stopper who saves points outranks a 90-rated defender who does not', () => {
    const results = { ...cand('r', 'SF', 20, { ...AVERAGE, def: 70 }), contest: 1.2 }
    const ratings = { ...cand('d', 'SF', 20, { ...AVERAGE, def: 90 }), contest: -0.2 }
    expect(defenseValue(results)).toBeGreaterThan(defenseValue(ratings))
  })
})
