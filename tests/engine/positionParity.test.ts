import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { generatePlayer } from '../../src/engine/player/generate'
import { computeOvr } from '../../src/engine/player/ratings'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { autoRotation } from '../../src/engine/sim/rotation'
import type { Player, Position, Team } from '../../src/engine/types'

const league = createLeague({ seed: 1, userTeamIndex: 0, name: 'G' })
const base = Object.values(league.teams)[0]
const POS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SG', 'SF', 'PF', 'C', 'SF', 'PF', 'SG']
const N = 400

function build(id: string, seed: number, star?: Position, starOvr = 99) {
  const rng = Rng.fromSeed(seed)
  const players: Record<string, Player> = {}
  POS.forEach((pos, i) => {
    const isStar = star !== undefined && i === POS.indexOf(star)
    const p = generatePlayer(rng, { season: 1, targetOvr: isStar ? starOvr : 72, pos, age: 27 })
    p.id = `${id}_${i}`
    p.teamId = id
    players[p.id] = p
  })
  return { team: { ...base, id, rotation: autoRotation(Object.values(players)) } as Team, players }
}

/** Mean point margin of team A (optionally with a 99 star at `star`) vs. an all-72 team, home/away alternating. */
function margin(star: Position | undefined, n: number, starOvr = 99): { margin: number; ovr: number } {
  let diff = 0
  let ovr = 0
  for (let g = 0; g < n; g++) {
    const a = build('A', 100 + (g % 8), star, starOvr)
    const b = build('B', 500 + (g % 8))
    if (star !== undefined) {
      const s = a.players[`A_${POS.indexOf(star)}`]
      ovr += computeOvr(s.ratings, s.pos)
    }
    const players = { ...a.players, ...b.players }
    const rng = Rng.fromSeed(g + 1)
    const home = g % 2 === 0
    const res = home
      ? simGame(a.team, b.team, players, league.coaches, rng)
      : simGame(b.team, a.team, players, league.coaches, rng)
    diff += home ? res.homeScore - res.awayScore : res.awayScore - res.homeScore
  }
  return { margin: diff / n, ovr: ovr / n }
}

describe('position impact parity', () => {
  it('a 99 OVR at any position lifts a team by a similar margin', () => {
    const control = margin(undefined, N).margin
    const gains: Record<string, number> = {}
    const lines: string[] = []
    for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as Position[]) {
      const r = margin(pos, N)
      gains[pos] = r.margin - control
      lines.push(`${pos}: gain ${(r.margin - control).toFixed(2)} (star ovr ${r.ovr.toFixed(1)})`)
    }
    const vals = Object.values(gains)
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length
    for (const v of vals) expect(Math.abs(v - mean), lines.join(" | ")).toBeLessThan(2.2)
    expect(mean).toBeGreaterThan(7.5)
    // 11.5: go-to scorer styles (Offense / All-Around / Power) and the three-level scorer credit make a 99 a little more
    // ball-dominant (was 10.46 against a 10.5 bound before that change). 13: scoring badges were made twice as strong and
    // earn the ball (`BADGE_USAGE`), so a 99 with a full badge budget carries a team further (10.7 → 12.1).
    expect(mean).toBeLessThan(13)
  }, 300_000)
})
