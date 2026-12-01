import { describe, expect, it } from 'vitest'
import { SITUATIONS, optionsFor, rollSituation, situationWeights, type SituationId } from '../../src/engine/sim/situations'
import { STYLE_HABITS, type PlayStyle } from '../../src/engine/player/playStyle'
import type { Position, Ratings } from '../../src/engine/types'

const tend = (style: PlayStyle) => ({ ...STYLE_HABITS[style] })
const share = (pos: Position, style: PlayStyle, ids: SituationId[], n = 4000) => {
  const w = situationWeights(pos, tend(style), style)
  let hit = 0
  for (let i = 0; i < n; i++) if (ids.includes(rollSituation(77, i, i % 3, w))) hit++
  return hit / n
}
const flat = (v: number): Ratings => new Proxy({} as Ratings, { get: () => v })

describe('situations', () => {
  it('rollSituation is deterministic and only returns weighted situations', () => {
    const w = situationWeights('PG', tend('offense'), 'offense')
    for (let i = 0; i < 300; i++) {
      const a = rollSituation(5, i, 1, w)
      expect(rollSituation(5, i, 1, w)).toBe(a)
      expect(w[a]).toBeGreaterThan(0)
    }
  })
  it('a Power C lives in the paint, an Offense PG on the perimeter', () => {
    expect(share('C', 'power', ['paint', 'postUp'])).toBeGreaterThan(0.55)
    expect(share('PG', 'offense', ['keyTop', 'wing', 'isolation', 'pickAndRoll'])).toBeGreaterThan(0.55)
  })
  it('guards almost never post up', () => {
    const w = situationWeights('PG', tend('allAround'), 'allAround')
    const total = Object.values(w).reduce((a, b) => a + b, 0)
    expect(w.postUp / total).toBeLessThanOrEqual(0.05)
  })
  it('Power style raises paint+postUp share for the same PF', () => {
    expect(share('PF', 'power', ['paint', 'postUp'])).toBeGreaterThan(share('PF', 'allAround', ['paint', 'postUp']))
  })
  it('every situation offers a pass option; low-handle builds lose slash but keep two options', () => {
    for (const s of Object.values(SITUATIONS)) expect(s.options.some((o) => o.group === 'pass')).toBe(true)
    const low = optionsFor('keyTop', flat(30))
    expect(low.find((o) => o.id === 'slash')).toBeUndefined()
    expect(low.length).toBeGreaterThanOrEqual(2)
    for (const id of Object.keys(SITUATIONS) as SituationId[]) expect(optionsFor(id, flat(10)).length).toBeGreaterThanOrEqual(2)
  })
  it('when nothing passes its gate the fallback prefers a shot over a slash for a poor handler', () => {
    const ids = Object.keys(SITUATIONS) as SituationId[]
    for (const id of ids) {
      const o = optionsFor(id, flat(10))
      expect(o.some((x) => x.id === 'slash'), id).toBe(false)
    }
  })
})
