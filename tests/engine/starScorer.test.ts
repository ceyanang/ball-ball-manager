import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { simGame, starOf } from '../../src/engine/sim/game'
import { Rng } from '../../src/engine/rng'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { computeOvr } from '../../src/engine/player/ratings'

describe('star factor', () => {
  it('is 0 for ordinary scorers and 1 at a 99 scoring composite', () => {
    expect(starOf(80)).toBe(0)
    expect(starOf(99)).toBe(1)
    expect(starOf(95)).toBeGreaterThan(0)
  })
  it('a maxed scorer build in a star\'s spot plays like a go-to star (27+ ppg on 18+ shots)', () => {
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
    expect(pts / n).toBeGreaterThanOrEqual(27)
    // 18, not 19: dominant bigs are real scoring options now, so a guard star shares the ball a little more (still ~21 per 36 min).
    expect(fga / n).toBeGreaterThanOrEqual(18)
  })
})
