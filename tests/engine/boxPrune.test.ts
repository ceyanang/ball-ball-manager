import { describe, expect, it } from 'vitest'
import { advanceOffseason, startNewSeason } from '../../src/engine/gm/offseason'
import { fillRoster } from '../../src/engine/gm/roster'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simUntil } from '../../src/engine/season/advance'
import type { League } from '../../src/engine/types'

function nextSeason(l: League): League {
  const next = structuredClone(simUntil(l, 'playoffsEnd'))
  const rng = new Rng(next.rng)
  while (next.offseason!.step !== 'ready') advanceOffseason(next, rng)
  fillRoster(next, next.userTeamId, 13)
  startNewSeason(next, rng)
  return next
}

describe('box score pruning at the start of a season', () => {
  it('keeps last season\'s playoff games and the user\'s own, drops the rest, and clears older seasons', () => {
    const s1 = createLeague({ seed: 21, userTeamIndex: 4, name: 'B' })
    const s2 = nextSeason(s1)
    const boxed = (l: League, season: number) => l.games.filter((g) => g.season === season && g.result?.box.length)
    const played = s2.games.filter((g) => g.season === 1 && g.result)
    expect(played.length).toBeGreaterThan(500)
    for (const g of played) {
      const mine = g.homeId === s2.userTeamId || g.awayId === s2.userTeamId
      expect(!!g.result!.box.length, `${g.id} ${g.playoff ? 'playoff' : mine ? 'user' : 'other'}`).toBe(g.playoff !== null || mine)
    }
    expect(boxed(s2, 1).length).toBeLessThan(played.length * 0.4)
    // Results and the stat lines they fed are untouched.
    expect(played.every((g) => g.result!.homeScore + g.result!.awayScore > 0)).toBe(true)
    expect(Object.values(s2.statLines).some((x) => x.season === 1 && x.gp > 0)).toBe(true)
    expect(s2.progress.every((e) => e.season >= s2.season)).toBe(true)
    const s3 = nextSeason(s2)
    expect(boxed(s3, 1)).toHaveLength(0)
    // Games from before last season are gone entirely (nothing reads them), while last season's results stay.
    expect(s2.games.some((g) => g.season === 1)).toBe(true)
    expect(s3.games.some((g) => g.season === 1)).toBe(false)
    expect(s3.games.some((g) => g.season === 2 && g.result)).toBe(true)
    expect(boxed(s3, 2).length).toBeGreaterThan(0)
  }, 120_000)
})
