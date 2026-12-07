import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { simUntil } from '../../src/engine/season/advance'
import { advanceOffseason } from '../../src/engine/gm/offseason'
import { autoPick, currentSlot } from '../../src/engine/gm/draft'
import { fillRoster } from '../../src/engine/gm/roster'
import { Rng } from '../../src/engine/rng'
import type { BoxLine, League } from '../../src/engine/types'

/** League per-team-game averages over two simmed seasons (regular season games only). */
export function twoSeasonAverages(seed = 11) {
  let l: League = createLeague({ seed, userTeamIndex: 0, name: 'Cal' })
  const boxes: BoxLine[] = []
  let teamGames = 0
  for (let s = 0; s < 2; s++) {
    l = simUntil(l, 'regularEnd')
    for (const g of l.games) if (g.season === l.season && !g.playoff && g.result) { boxes.push(...g.result.box); teamGames += 2 }
    l = simUntil(l, 'playoffsEnd')
    if (s === 1) break
    const rng = new Rng(l.rng)
    for (let i = 0; i < 3; i++) advanceOffseason(l, rng)
    if (currentSlot(l)) autoPick(l)
    for (let i = 0; i < 3; i++) advanceOffseason(l, rng)
    fillRoster(l, l.userTeamId, 13)
    advanceOffseason(l, rng)
    l.rng = rng.state
  }
  const sum = (k: keyof BoxLine) => boxes.reduce((a, b) => a + (b[k] as number), 0)
  return {
    ppg: sum('pts') / teamGames,
    fg: (100 * sum('fgm')) / sum('fga'),
    tp: (100 * sum('tpm')) / sum('tpa'),
    ft: (100 * sum('ftm')) / sum('fta'),
    tov: sum('tov') / teamGames,
    reb: (sum('oreb') + sum('dreb')) / teamGames,
    stl: sum('stl') / teamGames,
    blk: sum('blk') / teamGames,
  }
}

/** Recorded before badges reached the sim (seed 11, two seasons). */
export const BASELINE = { ppg: 106.85, fg: 44.50, tp: 36.04, ft: 73.44, tov: 12.76, reb: 51.08, stl: 7.24, blk: 5.10 }

describe('badge calibration', () => {
  it('league averages with badges stay at the pre-badge baseline', { timeout: 600_000 }, () => {
    const a = twoSeasonAverages()
    console.log(JSON.stringify(a))
    expect(Math.abs(a.ppg - BASELINE.ppg)).toBeLessThanOrEqual(1.0)
    expect(Math.abs(a.fg - BASELINE.fg)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(a.tp - BASELINE.tp)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(a.tov - BASELINE.tov)).toBeLessThanOrEqual(0.3)
  })
})
