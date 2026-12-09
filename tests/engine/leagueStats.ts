import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import type { BoxLine, League, Player } from '../../src/engine/types'

export interface LeagueMeans { ppg: number; fgPct: number; tpPct: number; tpaPerTeamGame: number }

/** Sims `games` seeded games between rotating team pairs (golden-test pairing) and averages team box totals. */
export function leagueStats(seed: number, games: number, league?: League, players?: Record<string, Player>): LeagueMeans {
  const l = league ?? createLeague({ seed, userTeamIndex: 0, name: 'B' })
  const pl = players ?? l.players
  const ids = Object.keys(l.teams)
  let pts = 0, fgm = 0, fga = 0, tpm = 0, tpa = 0, teamGames = 0
  for (let s = 1; s <= games; s++) {
    const h = s % ids.length
    let a = (s * 7 + 3) % ids.length
    if (a === h) a = (h + 1) % ids.length
    const r = simGame(l.teams[ids[h]], l.teams[ids[a]], pl, l.coaches, Rng.fromSeed(seed * 100000 + s))
    for (const b of r.box as BoxLine[]) { pts += b.pts; fgm += b.fgm; fga += b.fga; tpm += b.tpm; tpa += b.tpa }
    teamGames += 2
  }
  return { ppg: pts / teamGames, fgPct: (100 * fgm) / fga, tpPct: (100 * tpm) / tpa, tpaPerTeamGame: tpa / teamGames }
}

/** Mean over seeds. */
export function leagueMeans(seeds: number[], games: number): LeagueMeans {
  const all = seeds.map((s) => leagueStats(s, games))
  const avg = (k: keyof LeagueMeans) => all.reduce((a, x) => a + x[k], 0) / all.length
  return { ppg: avg('ppg'), fgPct: avg('fgPct'), tpPct: avg('tpPct'), tpaPerTeamGame: avg('tpaPerTeamGame') }
}
