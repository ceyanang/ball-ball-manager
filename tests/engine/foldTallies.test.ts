import { describe, expect, it } from 'vitest'
import { compactTallies, emptyTally, foldOldTallies, tallyKey } from '../../src/engine/badges/tally'
import { createLeague } from '../../src/engine/league/create'
import { zoneSplits, seasonsWithTally } from '../../src/ui/badgeView'

function world() {
  const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'T' })
  const id = Object.keys(l.players)[0]
  for (let s = 1; s <= 10; s++) for (const po of [false, true]) {
    const t = emptyTally(s, po, id)
    t.games = 10; t.min = 300; t.zone.three.fga = 20; t.zone.three.fgm = 8; t.zone.three.astM = 5; t.clutchA = 2; t.clutchM = 1
    l.badgeTally[tallyKey(s, po, id)] = t
  }
  return { l, id }
}

describe('folding old badge tallies', () => {
  it('keeps recent seasons per-season and folds older ones with the career splits unchanged', () => {
    const { l, id } = world()
    const before = zoneSplits(l, id, 'career', false)
    compactTallies(l, 11)
    foldOldTallies(l, 7) // seasons 7..10 stay, 1..6 fold
    const mine = Object.values(l.badgeTally).filter((t) => t.playerId === id && !t.playoffs)
    expect(mine).toHaveLength(5)
    const folded = mine.find((t) => t.span)!
    expect(folded.span).toEqual({ from: 1, to: 6 })
    expect(folded.games).toBe(60)
    expect(zoneSplits(l, id, 'career', false)).toEqual(before)
    expect(zoneSplits(l, id, 'career', true).zones.find((z) => z.zone === 'three')!.fga).toBe(200)
  })

  it('per-season views skip the folded entry', () => {
    const { l, id } = world()
    compactTallies(l, 11)
    foldOldTallies(l, 7)
    expect(seasonsWithTally(l, id, false)).toEqual([10, 9, 8, 7])
    expect(zoneSplits(l, id, 6, false).zones.every((z) => z.fga === 0)).toBe(true)
    expect(zoneSplits(l, id, 8, false).zones.find((z) => z.zone === 'three')!.fga).toBe(20)
  })

  it('is idempotent and leaves full-detail (current) tallies alone', () => {
    const { l, id } = world()
    compactTallies(l, 10)
    foldOldTallies(l, 7)
    const once = JSON.stringify(l.badgeTally)
    foldOldTallies(l, 7)
    expect(JSON.stringify(l.badgeTally)).toBe(once)
    expect(l.badgeTally[tallyKey(10, false, id)].compact).toBeUndefined()
  })
})
