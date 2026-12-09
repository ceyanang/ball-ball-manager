import { describe, expect, it } from 'vitest'
import { leagueMeans } from './leagueStats'

/** League means before the skill curve (seeds 1–3 × 300 games, measured 2026-12-09): the curve must keep them. */
const BASELINE = { ppg: 106.59, fgPct: 45.33, tpPct: 35.61, tpaPerTeamGame: 29.28 }

describe('skill curve calibration', () => {
  it('league means stay near baseline', () => {
    const m = leagueMeans([1, 2, 3], 300)
    expect(Math.abs(m.ppg / BASELINE.ppg - 1)).toBeLessThan(0.02)
    expect(Math.abs(m.tpaPerTeamGame / BASELINE.tpaPerTeamGame - 1)).toBeLessThan(0.02)
    expect(Math.abs(m.fgPct - BASELINE.fgPct)).toBeLessThan(0.6)
    expect(Math.abs(m.tpPct - BASELINE.tpPct)).toBeLessThan(0.6)
  }, 300000)
})
