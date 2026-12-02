import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { simDays, simUntil } from '../../src/engine/season/advance'
import { computeAwards } from '../../src/engine/stories/awards'
import { isRookie } from '../../src/engine/stories/highlights'
import { ladder } from '../../src/engine/stories/ladders'

const done = simUntil(createLeague({ seed: 777, userTeamIndex: 5, name: 'Ladders' }), 'playoffsEnd')

describe('ladders', () => {
  it('end-of-season ladder leaders are the real MVP and Rookie of the Year', () => {
    const a = computeAwards(done)
    expect(ladder(done, 'mvp').rows[0].playerId).toBe(a.mvp)
    expect(ladder(done, 'rookie').rows[0].playerId).toBe(a.roy)
  })
  it('lists ranked players, rookies only on the rookie ladder, with movement', () => {
    const mid = simDays(createLeague({ seed: 5, userTeamIndex: 0, name: 'Mid' }), 30)
    const mvp = ladder(mid, 'mvp')
    expect(mvp.rows.length).toBeGreaterThan(0)
    expect(mvp.rows.map((r) => r.rank)).toEqual(mvp.rows.map((_, i) => i + 1))
    for (const r of mvp.rows) expect(Number.isFinite(r.score)).toBe(true)
    expect(mvp.rows.some((r) => r.move !== null)).toBe(true)
    for (const r of ladder(mid, 'rookie').rows) expect(isRookie(mid, mid.players[r.playerId])).toBe(true)
  })
  it('is empty before any game is played', () => {
    expect(ladder(createLeague({ seed: 9, userTeamIndex: 0, name: 'New' }), 'mvp').rows).toEqual([])
  })
})
