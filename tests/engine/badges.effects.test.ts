import { describe, expect, it } from 'vitest'
import { badgeEffects, UNIT } from '../../src/engine/badges/effects'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { ovrOf } from '../../src/engine/career/careerOvr'
import type { Player } from '../../src/engine/types'

describe('badge effects table', () => {
  const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'E' })
  const base = Object.values(l.players)[0]
  it('is empty for a player without badges', () => {
    const p = { ...base, badges: { held: {} } }
    expect(badgeEffects({ [p.id]: p }, [p.id])[p.id]).toEqual({})
  })
  it('a HoF badge is exactly 8x a Bronze', () => {
    const b = { ...base, badges: { held: { deadeye: 1 as const } } }
    const h = { ...base, badges: { held: { deadeye: 4 as const } } }
    expect(badgeEffects({ [h.id]: h }, [h.id])[h.id].deadeye).toBeCloseTo(8 * badgeEffects({ [b.id]: b }, [b.id])[b.id].deadeye!, 12)
    expect(badgeEffects({ [b.id]: b }, [b.id])[b.id].deadeye).toBe(UNIT.deadeye)
  })
})

describe('specialists', () => {
  it('a 76 OVR Gold Deadeye + Silver Catch & Shoot outshoots an 80 OVR with the same 3PT rating and no shooting badges', { timeout: 120_000 }, () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'E' })
    const [home, away] = Object.values(l.teams)
    const [s1, s2] = [home.rotation.starters[1], home.rotation.starters[2]]
    const mk = (id: string, ovrish: number, badges: Player['badges']): Player => {
      const p = structuredClone(l.players[id])
      for (const k of Object.keys(p.ratings) as (keyof Player['ratings'])[]) p.ratings[k] = ovrish
      Object.assign(p.ratings, { threePointShot: 88, shotIQ: 80, offensiveConsistency: 80, midRangeShot: 60, layup: 55, drivingDunk: 40, standingDunk: 40, closeShot: 55, postHook: 40, postFade: 40 })
      p.pos = 'SF'; p.heightIn = 79; p.playStyle = 'allAround'; p.badges = badges; p.injury = null
      return p
    }
    const spec = mk(s1, 74, { held: { deadeye: 3, catchShoot: 2 } })
    const gen = mk(s2, 80, { held: { clamps: 2, interceptor: 1 } })
    l.players[s1] = spec
    l.players[s2] = gen
    expect(ovrOf(spec)).toBeLessThan(ovrOf(gen))
    let a = { m: 0, n: 0 }, b = { m: 0, n: 0 }
    for (let s = 1; s <= 400; s++) {
      const r = simGame(home, away, l.players, l.coaches, Rng.fromSeed(1000 + s))
      const x = r.box.find((q) => q.playerId === s1)!, y = r.box.find((q) => q.playerId === s2)!
      a = { m: a.m + x.tpm, n: a.n + x.tpa }
      b = { m: b.m + y.tpm, n: b.n + y.tpa }
    }
    expect(a.n).toBeGreaterThan(400)
    expect(b.n).toBeGreaterThan(400)
    expect(a.m / a.n).toBeGreaterThan(b.m / b.n)
  })
})

describe('scoring badges show in the box score', () => {
  it('a 99 shooter with Gold shooting badges scores clearly more than the same player without them', { timeout: 120_000 }, () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'E' })
    const [home, away] = Object.values(l.teams)
    const id = home.rotation.starters[1]
    const base = structuredClone(l.players[id])
    for (const k of Object.keys(base.ratings) as (keyof Player['ratings'])[]) base.ratings[k] = 99
    base.injury = null
    const ppg = (badges: Player['badges']) => {
      l.players[id] = { ...structuredClone(base), badges }
      let pts = 0
      for (let s = 1; s <= 600; s++) pts += simGame(home, away, l.players, l.coaches, Rng.fromSeed(5000 + s)).box.find((q) => q.playerId === id)!.pts
      return pts / 600 // 600 games: at 250 the gap (~3.5) could read under 2.5 by chance
    }
    const none = ppg({ held: {} })
    const gold = ppg({ held: { deadeye: 3, catchShoot: 3, agent3: 3, midMaestro: 3, spaceCreator: 3, greenMachine: 3, clutchShooter: 3, blinders: 3 } })
    expect(gold - none).toBeGreaterThan(2.5)
  })
})
