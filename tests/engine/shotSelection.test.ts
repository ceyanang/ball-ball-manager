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
