import { describe, expect, it } from 'vitest'
import { canEnterPrime, enterPrime, primeActive, primeYearsPast29, PRIME } from '../../src/engine/career/prime'
import { active } from './career.decline.test'
import type { League } from '../../src/engine/types'

const me = (l: League) => l.players[l.career!.playerId]
function at(age: number, sp = 100) { const l = active(); me(l).age = age; l.career!.sp = sp; return l }

describe('enter your prime', () => {
  it('only at 22-28, with 100 SP, while active, once', () => {
    expect(PRIME).toMatchObject({ cost: 100, years: 4, minAge: 22, maxAge: 28 })
    expect(canEnterPrime(at(21)).ok).toBe(false)
    expect(canEnterPrime(at(29)).ok).toBe(false)
    expect(canEnterPrime(at(25, 99)).ok).toBe(false)
    const r = at(25); r.career!.status = 'retired'; expect(canEnterPrime(r).ok).toBe(false)
    for (const age of [22, 28]) {
      const l = at(age, 150)
      expect(canEnterPrime(l).ok).toBe(true)
      const s = enterPrime(l)
      expect(l.career!.sp).toBe(50)
      expect(s).toMatchObject({ startSeason: l.season, endSeason: l.season + 3, startAge: age })
      expect(canEnterPrime(l)).toEqual({ ok: false, reason: 'You already used your prime.' })
    }
  })
  it('active for four seasons, then over', () => {
    const l = at(24); enterPrime(l)
    for (let i = 0; i < 4; i++) expect(primeActive(l, l.season + i)).toBe(true)
    expect(primeActive(l, l.season + 4)).toBe(false)
    expect(primeActive(at(24))).toBe(false)
  })
  it('years past 29', () => {
    const l = at(28); const s = enterPrime(l)
    expect(primeYearsPast29(s)).toBe(2)
    const k = at(22); expect(primeYearsPast29(enterPrime(k))).toBe(0)
  })
  it('a new career has no prime', () => { expect(active().career!.prime).toBeUndefined() })
})

describe('prime bought in the offseason', () => {
  it('starts with next season, so he still gets four', () => {
    const l = at(26); l.phase = 'offseason'
    const s = enterPrime(l)
    expect(s.startSeason).toBe(l.season + 1)
    expect(s.endSeason).toBe(l.season + 4)
    expect(primeActive(l, l.season)).toBe(false)
    expect(primeActive(l, l.season + 4)).toBe(true)
  })
})

import { primeStrength } from '../../src/engine/career/prime'

describe('prime eases off over two seasons', () => {
  it('full, then 2/3, then 1/3, then gone', () => {
    const l = at(24); const s = enterPrime(l)
    expect(primeStrength(l, s.endSeason)).toBe(1)
    expect(primeStrength(l, s.endSeason + 1)).toBeCloseTo(2 / 3)
    expect(primeStrength(l, s.endSeason + 2)).toBeCloseTo(1 / 3)
    expect(primeStrength(l, s.endSeason + 3)).toBe(0)
    expect(primeStrength(l, s.startSeason - 1)).toBe(0)
  })
  it('a late prime (past 29) drops at once', () => {
    const l = at(28); const s = enterPrime(l)
    expect(primeStrength(l, s.endSeason)).toBe(1)
    expect(primeStrength(l, s.endSeason + 1)).toBe(0)
  })
  it('no prime, no strength', () => { expect(primeStrength(at(24))).toBe(0) })
})
