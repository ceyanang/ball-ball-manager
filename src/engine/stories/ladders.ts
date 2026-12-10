import type { BoxLine, Game, League, StatLine } from '../types'
import { tallyKey } from '../badges/tally'
import { contestSaved, leagueContestRates, mvpScore } from './awards'
import { isRookie } from './highlights'
import { gameScore } from './sentiment'

/** Days between a ladder and the one it is compared against ("last week"). */
export const LADDER_STEP = 7
export type LadderKind = 'mvp' | 'rookie'

export interface LadderRow {
  rank: number; playerId: string; teamId: string; score: number
  /** Places climbed since last week (negative = slid); null when he was not on last week's ladder. */
  move: number | null
  /** One short line on why he is here. */
  line: string
}
export interface Ladder { kind: LadderKind; day: number; games: number; rows: LadderRow[] }

interface Tot { teamId: string; gp: number; gs: number; pts: number; reb: number; ast: number; min: number; dfga: number; dfgm: number; box: Pick<BoxLine, 'pts' | 'fgm' | 'fga' | 'fta' | 'ftm' | 'oreb' | 'dreb' | 'stl' | 'ast' | 'blk' | 'pf' | 'tov'> }

/** The last regular-season day with a result this season. */
export function ladderDay(l: League): number {
  let d = 0
  for (const g of l.games) if (g.season === l.season && g.playoff === null && g.result && g.day > d) d = g.day
  return d
}

/** Ranks players using only regular-season games through `day`. */
export function ladderAt(l: League, kind: LadderKind, day: number, limit = 10): Ladder {
  const season = l.season
  const games: Game[] = l.games.filter((g) => g.season === season && g.playoff === null && g.result && g.day <= day)
  const wins: Record<string, number> = {}
  const played: Record<string, number> = {}
  const tot = new Map<string, Tot>()
  for (const g of [...games].sort((a, b) => a.day - b.day)) {
    const r = g.result!
    for (const [id, us, them] of [[g.homeId, r.homeScore, r.awayScore], [g.awayId, r.awayScore, r.homeScore]] as const) {
      played[id] = (played[id] ?? 0) + 1
      if (us > them) wins[id] = (wins[id] ?? 0) + 1
    }
    for (const b of r.box) {
      if (b.min <= 0) continue
      let t = tot.get(b.playerId)
      if (!t) { t = { teamId: b.teamId, gp: 0, gs: 0, pts: 0, reb: 0, ast: 0, min: 0, dfga: 0, dfgm: 0, box: { pts: 0, fgm: 0, fga: 0, fta: 0, ftm: 0, oreb: 0, dreb: 0, stl: 0, ast: 0, blk: 0, pf: 0, tov: 0 } }; tot.set(b.playerId, t) }
      t.teamId = b.teamId
      t.gp++; t.pts += b.pts; t.reb += b.oreb + b.dreb; t.ast += b.ast; t.min += b.min; t.dfga += b.dfga ?? 0; t.dfgm += b.dfgm ?? 0
      for (const k of Object.keys(t.box) as (keyof Tot['box'])[]) t.box[k] += b[k]
    }
  }
  const teamGames = Math.max(0, ...Object.values(played))
  const minGp = teamGames < 10 ? 1 : 0.5 * teamGames
  const rows: Omit<LadderRow, 'rank' | 'move'>[] = []
  const lg = leagueContestRates(l, season)
  for (const [id, t] of tot) {
    const p = l.players[id]
    if (!p || t.gp < minGp) continue
    if (kind === 'rookie' && !isRookie(l, p, season)) continue
    const pct = (wins[t.teamId] ?? 0) / Math.max(1, played[t.teamId] ?? 0)
    // The season MVP / ROY formula itself (`awards.ts`), so the ladder leader on the last day is the real winner.
    const line = { ...t.box, gp: t.gp, min: t.min, dfga: t.dfga, dfgm: t.dfgm } as unknown as StatLine
    const s = mvpScore({ p, s: line, teamId: t.teamId, gsPg: gameScore(t.box) / t.gp, avail: Math.min(1, t.gp / (0.85 * teamGames)), pct, contest: contestSaved(l.badgeTally[tallyKey(season, false, id)], lg, t.gp) })
    const rec = `${wins[t.teamId] ?? 0}-${(played[t.teamId] ?? 0) - (wins[t.teamId] ?? 0)}`
    rows.push({ playerId: id, teamId: t.teamId, score: s, line: `${(t.pts / t.gp).toFixed(1)} pts · ${(t.reb / t.gp).toFixed(1)} reb · ${(t.ast / t.gp).toFixed(1)} ast · team ${rec}` })
  }
  rows.sort((a, b) => b.score - a.score)
  return { kind, day, games: teamGames, rows: rows.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1, move: null })) }
}

/** The ladder as of the last played day, with movement against the ladder a week earlier. */
export function ladder(l: League, kind: LadderKind, limit = 10): Ladder {
  const day = ladderDay(l)
  const now = ladderAt(l, kind, day, 1000)
  const before = ladderAt(l, kind, day - LADDER_STEP, 1000)
  const was = new Map(before.rows.map((r) => [r.playerId, r.rank]))
  const rows = now.rows.slice(0, limit).map((r) => ({ ...r, move: was.has(r.playerId) && before.games > 0 ? was.get(r.playerId)! - r.rank : null }))
  return { ...now, rows }
}
