import type { BoxLine, GameResult } from '../types'

/**
 * Individual Defensive Rating (DRtg), Dean Oliver's formula as Basketball-Reference publishes it: points a player
 * allows per 100 possessions. It is ~80% the team's defense (points allowed per 100) and ~20% his own "stops"
 * (steals, blocks that end possessions, defensive rebounds, plus a minutes share of the team's forced misses and
 * turnovers, and a fouls share of missed free throws). Lower is better.
 *
 * Oliver computes it from season team totals. Here every game adds four additive pieces to the player's stat line,
 * weighted by his share of the team's minutes, so a season (or a traded player's two teams, or a career) is just
 * the sum of its games:
 *   stops    his stops
 *   dPoss    team possessions × his MP / team MP  (the possessions he "owns": Stop% = stops / dPoss)
 *   dOppPts  opponent points × the same weight
 *   dScPoss  opponent scoring possessions × the same weight
 */
export interface DefParts { stops: number; dPoss: number; dOppPts: number; dScPoss: number }

type Tot = Record<'min' | 'pts' | 'fgm' | 'fga' | 'ftm' | 'fta' | 'oreb' | 'dreb' | 'tov' | 'stl' | 'blk' | 'pf', number>

function totals(lines: BoxLine[]): Tot {
  let min = 0, pts = 0, fgm = 0, fga = 0, ftm = 0, fta = 0, oreb = 0, dreb = 0, tov = 0, stl = 0, blk = 0, pf = 0
  for (const b of lines) {
    min += b.min; pts += b.pts; fgm += b.fgm; fga += b.fga; ftm += b.ftm; fta += b.fta
    oreb += b.oreb; dreb += b.dreb; tov += b.tov; stl += b.stl; blk += b.blk; pf += b.pf
  }
  return { min, pts, fgm, fga, ftm, fta, oreb, dreb, tov, stl, blk, pf }
}

const div = (a: number, b: number) => (b > 0 ? a / b : 0)

/** Possessions for one side (Oliver's estimate, before averaging with the other side). */
const possOf = (t: Tot, o: Tot) => t.fga + 0.4 * t.fta - 1.07 * div(t.oreb, t.oreb + o.dreb) * (t.fga - t.fgm) + t.tov

/** Each player's DRtg pieces for one game, keyed by player id (players with minutes only). */
export function gameDefParts(res: GameResult): Record<string, DefParts> {
  const out: Record<string, DefParts> = {}
  const teamIds = [...new Set(res.box.map((b) => b.teamId))]
  if (teamIds.length !== 2) return out
  for (const teamId of teamIds) {
    const mine = res.box.filter((b) => b.teamId === teamId)
    const T = totals(mine)
    const O = totals(res.box.filter((b) => b.teamId !== teamId))
    if (T.min <= 0) continue
    const poss = 0.5 * (possOf(T, O) + possOf(O, T))
    const dorPct = div(O.oreb, O.oreb + T.dreb)
    const dfgPct = div(O.fgm, O.fga)
    const fmwt = div(dfgPct * (1 - dorPct), dfgPct * (1 - dorPct) + (1 - dfgPct) * dorPct)
    const ftMiss = O.fta > 0 ? 1 - O.ftm / O.fta : 0
    const scPoss = O.fgm + (1 - ftMiss ** 2) * O.fta * 0.4
    for (const b of mine) {
      if (b.min <= 0) continue
      const stops1 = b.stl + b.blk * fmwt * (1 - 1.07 * dorPct) + b.dreb * (1 - fmwt)
      const stops2 =
        (div(O.fga - O.fgm - T.blk, T.min) * fmwt * (1 - 1.07 * dorPct) + div(O.tov - T.stl, T.min)) * b.min +
        div(b.pf, T.pf) * 0.4 * O.fta * ftMiss ** 2
      // Oliver's Stop% = stops × Opp MP / (poss × MP); Opp MP = team MP (both sides play the same clock).
      const w = b.min / T.min
      out[b.playerId] = { stops: stops1 + stops2, dPoss: poss * w, dOppPts: O.pts * w, dScPoss: scPoss * w }
    }
  }
  return out
}

/** DRtg from summed pieces, or null when there's nothing to rate (no tracked games / possessions). */
export function drtgOf(s: { stops?: number; dPoss?: number; dOppPts?: number; dScPoss?: number }): number | null {
  if (!s.dPoss || !s.dScPoss) return null
  const teamDrtg = (100 * (s.dOppPts ?? 0)) / s.dPoss
  const ptsPerScPoss = (s.dOppPts ?? 0) / s.dScPoss
  const stopPct = Math.min(1, Math.max(0, (s.stops ?? 0) / s.dPoss))
  return teamDrtg + 0.2 * (100 * ptsPerScPoss * (1 - stopPct) - teamDrtg)
}

/** Opponent points per 100 possessions for one team over a set of games (the team-level DRtg). */
export function teamDrtg(results: GameResult[], teamId: string): number | null {
  let pts = 0, poss = 0
  for (const r of results) {
    const T = totals(r.box.filter((b) => b.teamId === teamId))
    const O = totals(r.box.filter((b) => b.teamId !== teamId))
    if (T.min <= 0) continue
    pts += O.pts
    poss += 0.5 * (possOf(T, O) + possOf(O, T))
  }
  return poss > 0 ? (100 * pts) / poss : null
}
