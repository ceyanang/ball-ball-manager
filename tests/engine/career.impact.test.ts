import { describe, expect, it } from 'vitest'
import { impactScore } from '../../src/engine/career/impact'
import { gameScore } from '../../src/engine/stories/sentiment'
import type { BoxLine } from '../../src/engine/types'

const base: BoxLine = {
  playerId: 'p', teamId: 't', gs: true, min: 32, pts: 12, oreb: 1, dreb: 4, ast: 3, stl: 1, blk: 0,
  tov: 2, pf: 2, fgm: 5, fga: 11, tpm: 1, tpa: 3, ftm: 1, fta: 2, pm: 0,
}

describe('impact score (the coach grade for trust and SP)', () => {
  it('a defensive / playmaking night grades level with an extra-scoring night, unlike game score', () => {
    // +8 points on +3 makes in +5 shots...
    const scorer = { ...base, pts: 20, fgm: 8, fga: 16 }
    // ...versus +3 steals, +2 blocks, +4 assists, +3 boards and a better +/- with the same shooting.
    const stopper = { ...base, stl: 4, blk: 2, ast: 7, dreb: 7, pm: 8 }
    expect(gameScore(scorer) - gameScore(stopper)).toBeGreaterThan(-3)
    expect(impactScore(stopper)).toBeGreaterThan(impactScore(scorer))
  })

  it('a scoring night still counts, and on par with game score scale', () => {
    expect(impactScore({ ...base, pts: 20, fgm: 8, fga: 16 })).toBeGreaterThan(impactScore(base))
    expect(Math.abs(impactScore(base) - gameScore(base))).toBeLessThan(3)
  })

  it('clamps +/- per game, also on summed stat lines', () => {
    expect(impactScore({ ...base, pm: 60 })).toBe(impactScore({ ...base, pm: 20 }))
    const two = { ...base, pm: 40 }
    expect(impactScore(two, 2)).toBeGreaterThan(impactScore(two, 1))
  })
})
