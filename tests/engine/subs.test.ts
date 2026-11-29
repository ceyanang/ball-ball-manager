import { describe, expect, it } from 'vitest'
import { generatePlayer } from '../../src/engine/player/generate'
import { Rng } from '../../src/engine/rng'
import { SLOT_IDX } from '../../src/engine/sim/rotation'
import { chooseSubs, isBlowout, isCrunch, type SubInput } from '../../src/engine/sim/subs'
import type { Player, Position } from '../../src/engine/types'

const rng = Rng.fromSeed(7)
function mk(id: string, pos: Position, ovr: number): Player {
  const p = generatePlayer(rng, { season: 1, targetOvr: ovr, pos, age: 27 })
  p.id = id
  p.ratings.stamina = 70
  return p
}
const STARTERS: [string, Position][] = [['s0', 'PG'], ['s1', 'SG'], ['s2', 'SF'], ['s3', 'PF'], ['s4', 'C']]
const BENCH: [string, Position][] = [['b0', 'PG'], ['b1', 'SG'], ['b2', 'SF'], ['b3', 'PF'], ['b4', 'C'], ['b5', 'SF'], ['b6', 'PF']]
const players: Record<string, Player> = {}
for (const [id, pos] of STARTERS) players[id] = mk(id, pos, 80)
for (const [id, pos] of BENCH) players[id] = mk(id, pos, 65)

/** A quarter-end-ish snapshot where everyone is exactly on their minutes plan (nobody ahead, nobody owed). */
function base(over: Partial<SubInput> = {}): SubInput {
  const starters = STARTERS.map(([id]) => id)
  const elapsed = over.elapsed ?? 12, gameMinutes = 48
  const target: Record<string, number> = {}
  starters.forEach((id) => (target[id] = 32))
  BENCH.forEach(([id], i) => (target[id] = [22, 18, 14, 10, 4, 2, 0][i]))
  const played: Record<string, number> = {}
  const stint: Record<string, number> = {}
  for (const id of Object.keys(target)) { played[id] = (target[id] * elapsed) / gameMinutes; stint[id] = 2 }
  for (const id of Object.keys(target)) if (!starters.includes(id)) stint[id] = 0
  return {
    period: 2, minuteInPeriod: 0, periodMinutes: 12, elapsed, gameMinutes, margin: 0,
    onCourt: starters, sitting: BENCH.map(([id]) => id), stint, played, target, starters, players, blowoutSeen: false, ...over,
  }
}

/** Sitters who have rested the whole game so far, so they are owed their plan minutes. */
const rested = (i: SubInput) => { for (const id of i.sitting) i.played[id] = 0; return i }

describe('chooseSubs', () => {
  it('rests a starter with a long stint and brings in the best-fitting sitter', () => {
    const i = base()
    i.stint.s0 = 13
    i.played.s0 = 13
    i.sitting = ['b4', 'b0', 'b1']
    rested(i)
    expect(chooseSubs(i)).toEqual([{ slot: 0, out: 's0', in: 'b0' }])
  })

  it('prefers an adjacent position over a better but distant one', () => {
    const i = base()
    i.stint.s1 = 13
    i.played.s1 = 13
    const strongC = mk('bigC', 'C', 90)
    i.players = { ...players, bigC: strongC }
    i.target.bigC = 22
    i.played.bigC = 5.5
    i.stint.bigC = 0
    i.sitting = ['bigC', 'b0']
    rested(i)
    const swaps = chooseSubs(i)
    expect(swaps).toHaveLength(1)
    expect(swaps[0]).toEqual({ slot: 1, out: 's1', in: 'b0' })
  })

  it('never makes more than 2 swaps and keeps 5 distinct on court', () => {
    const i = base()
    for (const id of i.onCourt) { i.stint[id] = 14; i.played[id] = 14 }
    rested(i)
    const swaps = chooseSubs(i)
    expect(swaps.length).toBeGreaterThan(0)
    expect(swaps.length).toBeLessThanOrEqual(2)
    const court = [...i.onCourt]
    for (const s of swaps) {
      expect(court[s.slot]).toBe(s.out)
      court[s.slot] = s.in
    }
    expect(new Set(court).size).toBe(5)
  })

  it('does nothing when everyone is on plan', () => {
    expect(chooseSubs(base())).toEqual([])
  })

  it('blowout rests starters, and brings them back when the margin falls under 12', () => {
    const rest = chooseSubs(base({ period: 4, minuteInPeriod: 4, margin: 26, elapsed: 36 }))
    expect(rest.length).toBeGreaterThan(0)
    for (const s of rest) {
      expect(STARTERS.map(([id]) => id)).toContain(s.out)
      expect(s.in.startsWith('b')).toBe(true)
    }
    const swapped = base({ period: 4, minuteInPeriod: 4, margin: 8, elapsed: 36, blowoutSeen: true })
    swapped.onCourt = ['b0', 'b1', 'b2', 'b3', 'b4']
    swapped.sitting = ['s0', 's1', 's2', 's3', 's4', 'b5', 'b6']
    const back = chooseSubs(swapped)
    expect(back.length).toBeGreaterThan(0)
    for (const s of back) expect(s.in.startsWith('s')).toBe(true)
  })

  it('stays put in a blowout margin between 12 and 20 (before crunch time)', () => {
    const i = base({ period: 4, minuteInPeriod: 2, margin: 15, elapsed: 38 })
    i.onCourt = ['b0', 'b1', 'b2', 'b3', 'b4']
    i.sitting = ['s0', 's1', 's2', 's3', 's4', 'b5', 'b6']
    expect(chooseSubs(i)).toEqual([])
  })

  it('clutch: a close game in the last 4 minutes makes no resting swaps', () => {
    const i = base({ period: 4, minuteInPeriod: 9, margin: 5, elapsed: 45 })
    for (const id of i.onCourt) { i.stint[id] = 14; i.played[id] = 40 }
    expect(chooseSubs(i)).toEqual([])
  })

  it('returns [] when nobody is sitting', () => {
    const i = base({ sitting: [] })
    i.stint.s0 = 20
    expect(chooseSubs(i)).toEqual([])
  })

  it('is deterministic and adjacent-leaning', () => {
    const i = base()
    for (const id of i.onCourt) { i.stint[id] = 12; i.played[id] = 12 }
    rested(i)
    const a = chooseSubs(i), b = chooseSubs(i)
    expect(a).toEqual(b)
    for (const s of a) expect(Math.abs(SLOT_IDX[players[s.in].pos] - s.slot)).toBeLessThanOrEqual(1)
  })

  it('a rested blowout never swaps one starter for another', () => {
    const i = base({ period: 4, minuteInPeriod: 4, margin: 26, elapsed: 36, blowoutSeen: true })
    i.onCourt = ['s0', 'b1', 'b2', 'b3', 'b4']
    i.sitting = ['s1', 's2', 's3', 's4', 'b0', 'b5', 'b6']
    rested(i)
    const swaps = chooseSubs(i)
    expect(swaps.length).toBeGreaterThan(0)
    for (const w of swaps) expect(w.in.startsWith('b')).toBe(true)
  })

  it('a close Q3 game that was never a blowout does not shove bench players out', () => {
    const i = base({ period: 3, minuteInPeriod: 5, margin: 5, elapsed: 29 })
    i.onCourt = ['b0', 'b1', 'b2', 'b3', 'b4']
    i.sitting = ['s0', 's1', 's2', 's3', 's4', 'b5', 'b6']
    for (const id of i.onCourt) i.stint[id] = 3
    expect(chooseSubs(i)).toEqual([])
  })

  it('clutch brings the starters back in and keeps them there', () => {
    const i = base({ period: 4, minuteInPeriod: 9, margin: 5, elapsed: 45 })
    i.onCourt = ['b0', 's1', 's2', 'b3', 's4']
    i.sitting = ['s0', 's3', 'b1', 'b2', 'b4', 'b5', 'b6']
    const swaps = chooseSubs(i)
    expect(swaps.map((w) => w.in).sort()).toEqual(['s0', 's3'])
    expect(swaps.map((w) => w.out).sort()).toEqual(['b0', 'b3'])
  })

  it('overtime tip in a tied game does not rest starters', () => {
    const i = base({ period: 5, minuteInPeriod: 0, periodMinutes: 5, margin: 0, elapsed: 48, gameMinutes: 53 })
    for (const id of i.onCourt) { i.stint[id] = 14; i.played[id] = 34 }
    rested(i)
    expect(chooseSubs(i)).toEqual([])
  })

  it('crunch time (Q4, 7 min left, down 12) brings the rested starters back', () => {
    const i = base({ period: 4, minuteInPeriod: 5, margin: -12, elapsed: 41 })
    i.onCourt = ['b0', 'b1', 'b2', 'b3', 'b4']
    i.sitting = ['s0', 's1', 's2', 's3', 's4', 'b5', 'b6']
    for (const id of i.onCourt) i.stint[id] = 3
    const swaps = chooseSubs(i)
    expect(swaps.map((w) => w.in).sort()).toEqual(['s0', 's1', 's2', 's3', 's4'])
  })

  it('crunch time ignores the minutes plan: starters ahead of plan with long stints stay on', () => {
    const i = base({ period: 4, minuteInPeriod: 5, margin: 9, elapsed: 41 })
    for (const id of i.onCourt) { i.stint[id] = 14; i.played[id] = 40 }
    rested(i)
    expect(chooseSubs(i)).toEqual([])
  })

  it('crunch time: a gassed starter sits for the bench player the plan trusts most, not a deep-bench body', () => {
    const i = base({ period: 4, minuteInPeriod: 5, margin: 3, elapsed: 41 })
    i.energy = { s2: 30 }
    rested(i)
    const swaps = chooseSubs(i)
    expect(swaps).toEqual([{ slot: 2, out: 's2', in: 'b0' }])
  })

  it('crunch time: a sitting starter waits until he has his legs back', () => {
    const i = base({ period: 4, minuteInPeriod: 5, margin: 3, elapsed: 41 })
    i.onCourt = ['s0', 's1', 'b2', 's3', 's4']
    i.sitting = ['s2', 'b0', 'b1', 'b3', 'b4', 'b5', 'b6']
    i.energy = { s2: 45 }
    expect(chooseSubs(i)).toEqual([])
    i.energy = { s2: 60 }
    expect(chooseSubs(i)).toEqual([{ slot: 2, out: 'b2', in: 's2' }])
  })

  it('crunch time is only for games still in reach', () => {
    expect(isCrunch(4, 8, 18)).toBe(true)
    expect(isCrunch(4, 8, 19)).toBe(false)
    expect(isCrunch(4, 2, 10)).toBe(true)
    expect(isCrunch(4, 2, 11)).toBe(false)
    expect(isCrunch(4, 9, 0)).toBe(false)
    expect(isCrunch(3, 2, 0)).toBe(false)
  })

  it('a Q4 blowout needs a bigger lead the more time is left', () => {
    expect(isBlowout(4, 22, 10)).toBe(false)
    expect(isBlowout(4, 24, 10)).toBe(true)
    expect(isBlowout(4, 20, 5)).toBe(true)
    expect(isBlowout(4, 20)).toBe(true)
  })

  it('never empties the floor of starters outside a blowout', () => {
    const i = base()
    i.onCourt = ['s0', 'b1', 'b2', 'b3', 'b4']
    i.sitting = ['s1', 's2', 's3', 's4', 'b0', 'b5', 'b6']
    i.stint.s0 = 14
    i.played.s0 = 20
    for (const id of ['b1', 'b2', 'b3', 'b4']) i.stint[id] = 2
    rested(i)
    for (const w of chooseSubs(i)) expect(w.out === 's0' && w.in.startsWith('b')).toBe(false)
  })

  it('keeps two starters on while the opponent has its starters out there', () => {
    const i = base({ oppStarters: 5 })
    i.onCourt = ['s0', 's1', 'b2', 'b3', 'b4']
    i.sitting = ['s2', 's3', 's4', 'b0', 'b1', 'b5', 'b6']
    for (const id of ['s0', 's1']) { i.stint[id] = 14; i.played[id] = 20 }
    for (const id of ['b2', 'b3', 'b4']) i.stint[id] = 2
    i.played.b0 = 0
    i.played.b1 = 0
    const benchOut = (sw: ReturnType<typeof chooseSubs>) => sw.filter((w) => w.out.startsWith('s') && w.in.startsWith('b')).length
    expect(benchOut(chooseSubs(i))).toBe(0)
    // Against a bench unit, one of them can take his breather.
    expect(benchOut(chooseSubs({ ...i, oppStarters: 1 }))).toBe(1)
  })
})
