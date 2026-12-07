import { describe, expect, it } from 'vitest'
import { allocate } from '../../src/engine/badges/allocate'
import { pointsUsed } from '../../src/engine/badges/budget'

const one = { maxSteps: 1, stepPerBadge: 1 }
const many = { maxSteps: 99, stepPerBadge: 1 }

describe('badge allocation', () => {
  it('never downgrades', () => {
    const r = allocate({ held: { deadeye: 3 } }, { deadeye: { tier: 1, strength: 5 } }, 40, many)
    expect(r.next.held.deadeye).toBe(3)
    expect(r.gained).toEqual([])
  })
  it('an over-budget player keeps everything and gains nothing', () => {
    const held = { deadeye: 4, clamps: 3, dimer: 3, ftAce: 2, anchor: 1, riseUp: 1 } as const
    expect(pointsUsed({ held })).toBe(20)
    const r = allocate({ held }, { proTouch: { tier: 1, strength: 9 }, ftAce: { tier: 3, strength: 9 } }, 8, many)
    expect(r.next.held).toEqual(held)
    expect(r.gained).toEqual([])
  })
  it('the 8-badge cap blocks a 9th badge but allows upgrades', () => {
    const held = { acrobat: 1, posterizer: 1, riseUp: 1, proTouch: 1, deadeye: 1, catchShoot: 1, agent3: 1, clamps: 1 } as const
    const r = allocate({ held }, { dimer: { tier: 2, strength: 50 }, clamps: { tier: 2, strength: 1 } }, 40, many)
    expect(r.next.held.dimer).toBeUndefined()
    expect(r.next.held.clamps).toBe(2)
  })
  it('upgrades a held badge before adding a new one', () => {
    // Room for one: Silver → Gold costs 2; a new Bronze costs 1 but the upgrade goes first.
    const r = allocate({ held: { deadeye: 2 } }, { deadeye: { tier: 3, strength: 1 }, clamps: { tier: 1, strength: 30 } }, 4, one)
    expect(r.next.held.deadeye).toBe(3)
    expect(r.next.held.clamps).toBeUndefined()
  })
  it('climbs one tier per pass', () => {
    const r = allocate({ held: {} }, { deadeye: { tier: 4, strength: 9 } }, 40, many)
    expect(r.next.held.deadeye).toBe(1)
    const s = allocate({ held: {} }, { deadeye: { tier: 4, strength: 9 } }, 40, { maxSteps: 99, stepPerBadge: 4 })
    expect(s.next.held.deadeye).toBe(4)
  })
  it('maxSteps 1 gains at most one', () => {
    const r = allocate({ held: {} }, { deadeye: { tier: 2, strength: 9 }, clamps: { tier: 2, strength: 8 }, dimer: { tier: 1, strength: 7 } }, 40, one)
    expect(r.gained.length).toBe(1)
    expect(r.gained[0].id).toBe('deadeye')
  })
  it('does not mutate the input', () => {
    const cur = { held: { deadeye: 1 as const } }
    allocate(cur, { deadeye: { tier: 2, strength: 1 } }, 40, one)
    expect(cur.held.deadeye).toBe(1)
  })
})

describe('maxNew', () => {
  it('limits brand-new badges but not upgrades', () => {
    const r = allocate({ held: { clamps: 1 } }, { deadeye: { tier: 1, strength: 9 }, dimer: { tier: 1, strength: 8 }, clamps: { tier: 2, strength: 1 } }, 40, { maxSteps: 9, stepPerBadge: 1, maxNew: 1 })
    expect(r.next.held).toEqual({ clamps: 2, deadeye: 1 })
  })
})
