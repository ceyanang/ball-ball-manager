import { describe, expect, it } from 'vitest'
import { LOOK_CUTOFF, lookFor } from '../../src/engine/sim/moments'
import { blendDefense, chargeChance, coverageFor, passRisk, stealChance, stripChance } from '../../src/engine/sim/situationPlay'
import type { Ratings } from '../../src/engine/types'

const mk = (v: number, over: Partial<Ratings> = {}): Ratings => new Proxy({} as Ratings, { get: (_t, k) => (k in over ? (over as Record<string | symbol, number>)[k] : v) })

describe('situationPlay', () => {
  it('blendDefense weights the primary defender 60/40', () => {
    expect(blendDefense(80, 40)).toBeCloseTo(64)
  })
  it('steal chance rises for worse passers and better defenders', () => {
    const d = mk(70)
    expect(stealChance(mk(40), d)).toBeGreaterThan(stealChance(mk(80), d))
    expect(stealChance(mk(60), mk(90))).toBeGreaterThan(stealChance(mk(60), mk(40)))
  })
  it('strip chance rises as ball handle falls and as the defender gets better', () => {
    expect(stripChance(mk(70, { ballHandle: 30 }), mk(70))).toBeGreaterThan(stripChance(mk(70, { ballHandle: 90 }), mk(70)))
    expect(stripChance(mk(70), mk(95))).toBeGreaterThan(stripChance(mk(70), mk(40)))
  })
  it('chances stay inside their clamps at the extremes', () => {
    for (const [a, b] of [[1, 99], [99, 1]]) {
      for (const f of [stealChance, stripChance, chargeChance]) {
        const v = f(mk(a), mk(b))
        expect(v).toBeGreaterThanOrEqual(0.01)
        expect(v).toBeLessThanOrEqual(0.35)
      }
    }
  })
  it('coverageFor is monotonic and lines up with the look cut-offs', () => {
    const rank = { 'Tightly guarded': 0, Guarded: 1, Open: 2, 'Wide open': 3 }
    const ps = [0.2, 0.4, LOOK_CUTOFF.yellow, 0.52, LOOK_CUTOFF.green, 0.8]
    for (let i = 1; i < ps.length; i++) expect(rank[coverageFor(ps[i])]).toBeGreaterThanOrEqual(rank[coverageFor(ps[i - 1])])
    expect(coverageFor(LOOK_CUTOFF.green)).toBe('Wide open')
    expect(coverageFor(LOOK_CUTOFF.yellow)).toBe('Open')
    expect(coverageFor(0.2)).toBe('Tightly guarded')
    expect(lookFor(LOOK_CUTOFF.green)).toBe('green')
  })
  it('passRisk goes green to red as the steal chance grows', () => {
    expect(passRisk(0.03)).toBe('green')
    expect(passRisk(0.1)).toBe('yellow')
    expect(passRisk(0.2)).toBe('red')
  })
})
