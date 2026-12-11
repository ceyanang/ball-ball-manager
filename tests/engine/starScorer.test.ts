import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { scoringOf, simGame, starOf } from '../../src/engine/sim/game'
import type { PlayStyle } from '../../src/engine/player/playStyle'
import { Rng } from '../../src/engine/rng'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { computeOvr } from '../../src/engine/player/ratings'

describe('star factor', () => {
  it('is 0 for ordinary scorers and 1 at a 99 scoring composite', () => {
    expect(starOf(80)).toBe(0)
    expect(starOf(99)).toBe(1)
    expect(starOf(95)).toBeGreaterThan(0)
  })
  it('a maxed scorer build in a star\'s spot plays like a go-to star (23+ ppg on 17+ shots)', () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'x' })
    const star = Object.values(l.players).filter((p) => p.pos === 'SG' && p.teamId).sort((a, b) => computeOvr(b.ratings, b.pos) - computeOvr(a.ratings, a.pos))[0]
    star.ratings = { ...BUILD_TEMPLATES.find((t) => t.id === 'sharpshooter')!.max }
    star.playStyle = 'offense'
    const me = l.teams[star.teamId!]
    const opps = Object.values(l.teams).filter((t) => t !== me)
    const rng = Rng.fromSeed(3)
    let pts = 0, fga = 0
    const n = 160
    for (let g = 0; g < n; g++) {
      const o = opps[g % opps.length]
      const r = g % 2 ? simGame(me, o, l.players, l.coaches, rng) : simGame(o, me, l.players, l.coaches, rng)
      const b = r.box.find((x) => x.playerId === star.id)!
      pts += b.pts; fga += b.fga
    }
    // 23 (was 25, 27): the skill curve makes a 99 an edge over an 80, not 2.5x the touches, so all-around players share the ball;
    // centers got a usage lift (`K.posUsage`) so a guard star shares a little more again.
    expect(pts / n).toBeGreaterThanOrEqual(23)
    // 17, not 18/19: dominant bigs are real scoring options now, so a guard star shares the ball a little more (still ~20 per 36 min).
    expect(fga / n).toBeGreaterThanOrEqual(17)
  })
})

describe('play style balance', () => {
  it('a three-level scorer gets credit for his third zone, capped at 99', () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'x' })
    const r = { ...Object.values(l.players)[0].ratings, layup: 90, drivingDunk: 60, standingDunk: 50, closeShot: 70, postControl: 40, postHook: 40, postFade: 40, midRangeShot: 90, threePointShot: 90 }
    expect(scoringOf(r)).toBeGreaterThan(scoringOf({ ...r, midRangeShot: 70 }) + 2)
    expect(scoringOf({ ...r, layup: 99, midRangeShot: 99, threePointShot: 99 })).toBe(99)
  })
  it('the same two-way star scores about as much as All-Around or Power as he does as Offense', () => {
    const l = createLeague({ seed: 7, userTeamIndex: 0, name: 'x' })
    const star = Object.values(l.players).filter((p) => p.pos === 'SF' && p.teamId).sort((a, b) => computeOvr(b.ratings, b.pos) - computeOvr(a.ratings, a.pos))[0]
    star.ratings = {
      ...star.ratings, closeShot: 90, midRangeShot: 90, threePointShot: 92, layup: 92, drivingDunk: 90, standingDunk: 78, postControl: 82, postHook: 75, postFade: 82,
      passAccuracy: 94, passIQ: 95, passVision: 95, ballHandle: 92, perimeterDefense: 88, steal: 85, defensiveRebound: 80, strength: 80, stamina: 95,
    }
    // Styles alone: no badges (his seeded ones came from his old ratings and would favour one style's shot diet).
    star.badges = { held: {} }
    const me = l.teams[star.teamId!]
    const opps = Object.values(l.teams).filter((t) => t !== me)
    const ppg = (style: PlayStyle) => {
      star.playStyle = style
      const rng = Rng.fromSeed(5)
      let pts = 0
      const n = 100
      for (let g = 0; g < n; g++) {
        const o = opps[g % opps.length]
        const r = g % 2 ? simGame(me, o, l.players, l.coaches, rng) : simGame(o, me, l.players, l.coaches, rng)
        pts += r.box.find((x) => x.playerId === star.id)!.pts
      }
      return pts / n
    }
    const off = ppg('offense')
    expect(ppg('allAround')).toBeGreaterThan(off - 2.5)
    expect(ppg('power')).toBeGreaterThan(off - 2.5)
    expect(ppg('allAround')).toBeGreaterThanOrEqual(22)
  })
})
