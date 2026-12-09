import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { insideOut, SHOT, shotComfort, simGame } from '../../src/engine/sim/game'
import type { BoxLine, Player } from '../../src/engine/types'

describe('shot selection', () => {
  it('jumper comfort fades below the comfort rating and floors out', () => {
    const c = SHOT.threeComfort
    expect(shotComfort(99, c)).toBe(1)
    expect(shotComfort(c.full, c)).toBe(1)
    expect(shotComfort(c.zero, c)).toBe(c.floor)
    expect(shotComfort(40, c)).toBe(c.floor)
    expect(shotComfort(65, c)).toBeGreaterThan(shotComfort(55, c))
  })

  it('a much better inside game leans a player away from jumpers', () => {
    expect(insideOut(70, 60, 80, SHOT.threeLean)).toBe(1)
    expect(insideOut(92, 70, 52, SHOT.threeLean)).toBe(SHOT.threeLean.min)
    expect(insideOut(90, 60, 75, SHOT.threeLean)).toBeLessThan(1)
  })

  it('a non-shooting center takes almost no threes; the same center with a real jumper takes plenty', () => {
    const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'S' })
    const ids = Object.keys(l.teams)
    const home = l.teams[ids[0]], away = l.teams[ids[1]]
    const c = home.rotation.starters[4]
    const run = (three: number) => {
      const players: Record<string, Player> = { ...l.players, [c]: { ...l.players[c], ratings: { ...l.players[c].ratings, threePointShot: three } } }
      const lines: BoxLine[] = []
      for (let s = 1; s <= 80; s++) lines.push(...simGame(home, away, players, l.coaches, Rng.fromSeed(s)).box.filter((b) => b.playerId === c))
      const fga = lines.reduce((a, b) => a + b.fga, 0), tpa = lines.reduce((a, b) => a + b.tpa, 0)
      return tpa / Math.max(1, fga)
    }
    expect(run(45)).toBeLessThan(0.04)
    expect(run(88)).toBeGreaterThan(0.25)
  })
})

import type { GameTally } from '../../src/engine/badges/tally'
import type { PlayStyle } from '../../src/engine/player/playStyle'

/** His zone attempts over `n` games with the given tweak (tally sink: no Rng, games unchanged). */
function zoneMix(tweak: (p: Player) => Player, n = 120): Record<string, number> {
  const l = createLeague({ seed: 5, userTeamIndex: 0, name: 'Z' })
  const ids = Object.keys(l.teams)
  const home = l.teams[ids[0]], away = l.teams[ids[1]]
  const id = home.rotation.starters[2]
  const players: Record<string, Player> = { ...l.players, [id]: tweak(structuredClone(l.players[id])) }
  const out: Record<string, number> = {}
  for (let s = 1; s <= n; s++) {
    const tally: Record<string, GameTally> = {}
    simGame(home, away, players, l.coaches, Rng.fromSeed(s), undefined, undefined, tally)
    for (const [z, t] of Object.entries(tally[id]?.zone ?? {})) out[z] = (out[z] ?? 0) + t.fga
  }
  return out
}

const scorer = (pos: Player['pos'], style: PlayStyle, r: Partial<Player['ratings']>) => (p: Player): Player => ({ ...p, pos, playStyle: style, ratings: { ...p.ratings, ...r } })
const MID_MAN = { midRangeShot: 88, threePointShot: 68, layup: 70, drivingDunk: 60, closeShot: 70, shotIQ: 80 }
const BALANCED = { midRangeShot: 78, threePointShot: 80, layup: 78, drivingDunk: 70, closeShot: 75, postControl: 70, postHook: 70, postFade: 70, shotIQ: 78 }

describe('shot mix follows skill, position and play style', () => {
  it('a mid-range scorer (DeRozan) takes more mids than threes', () => {
    const z = zoneMix(scorer('SF', 'allAround', MID_MAN))
    expect(z.mid).toBeGreaterThan(z.three)
  })
  it('the same (non-stretch) ratings at C put a smaller share of his shots into threes than at PG', () => {
    // Shares, not counts: position also changes his archetype and so his usage. A 75 three keeps him out of Stretch
    // Five, whose own three habit is meant to win (an 80-three center is a Lopez and shoots like one).
    const share = (z: Record<string, number>) => z.three / Object.values(z).reduce((a, b) => a + b, 0)
    const r = { ...BALANCED, threePointShot: 75 }
    const pg = zoneMix(scorer('PG', 'allAround', r)), c = zoneMix(scorer('C', 'allAround', r))
    expect(share(c)).toBeLessThan(share(pg))
  })
  it('Power takes fewer threes and more post/close shots than Offense with the same ratings', () => {
    const pw = zoneMix(scorer('PF', 'power', BALANCED)), of = zoneMix(scorer('PF', 'offense', BALANCED))
    expect(pw.three).toBeLessThan(of.three)
    expect(pw.post + pw.close).toBeGreaterThan(of.post + of.close)
  })
})
