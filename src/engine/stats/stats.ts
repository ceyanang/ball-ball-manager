import type { Game, League, StatLine } from '../types'
import { drtgOf, gameDefParts } from './drtg'

export const statKey = (season: number, playoffs: boolean, playerId: string, teamId: string) =>
  `${season}|${playoffs ? 'p' : 'r'}|${playerId}|${teamId}`

const SUM_KEYS = ['min', 'pts', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'pm'] as const

/** Contested-shot keys (optional: older lines lack them). */
const D_KEYS = ['dfga', 'dfgm'] as const
/** Defensive-rating pieces (optional: absent before box scores were rated). */
const R_KEYS = ['stops', 'dPoss', 'dOppPts', 'dScPoss'] as const

/** Opponents' FG% on shots `s` contested, or null if no tracked contests. */
export const oppFgPct = (s: { dfga?: number; dfgm?: number }): number | null => (s.dfga ? (s.dfgm ?? 0) / s.dfga : null)

const blank = (season: number, playoffs: boolean, playerId: string, teamId: string): StatLine => ({
  playerId, teamId, season, playoffs, gp: 0, gs: 0, min: 0, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0,
  pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0,
})

export function addBoxToStatLines(statLines: Record<string, StatLine>, game: Game): void {
  if (!game.result) return
  const playoffs = game.playoff !== null
  const def = gameDefParts(game.result)
  for (const b of game.result.box) {
    if (b.min <= 0) continue
    const k = statKey(game.season, playoffs, b.playerId, b.teamId)
    let s = statLines[k]
    if (!s) {
      s = statLines[k] = blank(game.season, playoffs, b.playerId, b.teamId)
      // Keep a cached index in step (a new string key is always the last one).
      const hit = indexCache.get(statLines)
      if (hit) {
        const group = k.slice(0, k.lastIndexOf('|'))
        const arr = hit.map.get(group)
        if (arr) arr.push(s)
        else hit.map.set(group, [s])
        if (!hit.n) hit.first = k
        hit.n++
        hit.last = k
      }
    }
    s.gp++
    if (b.gs) s.gs++
    // Written out field by field (plain property access); same sums in the same order as looping SUM_KEYS / D_KEYS / R_KEYS.
    s.min += b.min; s.pts += b.pts; s.oreb += b.oreb; s.dreb += b.dreb; s.ast += b.ast; s.stl += b.stl; s.blk += b.blk
    s.tov += b.tov; s.pf += b.pf; s.fgm += b.fgm; s.fga += b.fga; s.tpm += b.tpm; s.tpa += b.tpa; s.ftm += b.ftm; s.fta += b.fta
    s.pm += b.pm
    s.dfga = (s.dfga ?? 0) + (b.dfga ?? 0)
    s.dfgm = (s.dfgm ?? 0) + (b.dfgm ?? 0)
    const d = def[b.playerId]
    if (d) {
      s.stops = (s.stops ?? 0) + d.stops
      s.dPoss = (s.dPoss ?? 0) + d.dPoss
      s.dOppPts = (s.dOppPts ?? 0) + d.dOppPts
      s.dScPoss = (s.dScPoss ?? 0) + d.dScPoss
    }
  }
}

/** Adds a past game's defensive-rating pieces to stat lines that already hold its counting stats (save migration). */
export function addDefPartsToStatLines(statLines: Record<string, StatLine>, game: Game): void {
  if (!game.result?.box.length) return
  const def = gameDefParts(game.result)
  for (const b of game.result.box) {
    const s = statLines[statKey(game.season, game.playoff !== null, b.playerId, b.teamId)]
    const d = def[b.playerId]
    if (s && d) for (const key of R_KEYS) s[key] = (s[key] ?? 0) + d[key]
  }
}

/**
 * statLines grouped by `season|type|player`, cached per statLines object. Lines are mutated in place (fine: the
 * index holds the same objects); added or removed keys change the signature and rebuild it.
 */
interface StatIndex { n: number; first: string; last: string; epoch: number; map: Map<string, StatLine[]> }
const indexCache = new WeakMap<Record<string, StatLine>, StatIndex>()
/** Forgets the cached index of `statLines` (call after removing lines in bulk, which a signature check could miss inside a scope). */
export const dropStatIndex = (statLines: Record<string, StatLine>): void => { indexCache.delete(statLines) }
const sigOf = (keys: string[]) => ({ n: keys.length, first: keys[0] ?? '', last: keys[keys.length - 1] ?? '' })
/**
 * Inside a `trustStatIndex` scope each statLines object is checked once (listing ~thousands of keys) instead of on
 * every lookup; `addBoxToStatLines` keeps a cached index up to date as it adds lines, so lookups stay exact.
 */
let epoch = 0
let scopes = 0
export function trustStatIndex<T>(fn: () => T): T {
  if (scopes++ === 0) epoch++
  try { return fn() } finally { scopes-- }
}
function statIndex(statLines: Record<string, StatLine>): Map<string, StatLine[]> {
  const hit = indexCache.get(statLines)
  if (hit && scopes > 0 && hit.epoch === epoch) return hit.map
  const keys = Object.keys(statLines)
  const sig = sigOf(keys)
  if (hit && hit.n === sig.n && hit.first === sig.first && hit.last === sig.last) {
    hit.epoch = scopes > 0 ? epoch : -1
    return hit.map
  }
  const map = new Map<string, StatLine[]>()
  for (const k of keys) {
    const group = k.slice(0, k.lastIndexOf('|'))
    const arr = map.get(group)
    if (arr) arr.push(statLines[k])
    else map.set(group, [statLines[k]])
  }
  indexCache.set(statLines, { ...sig, epoch: scopes > 0 ? epoch : -1, map })
  return map
}

/**
 * `next` is `prev` with the lines under `changed` replaced by new objects (or added at the end), as a worker patch
 * makes it: hands over `prev`'s index with only those groups redone, so the next lookup doesn't rebuild it from scratch.
 * The groups it doesn't touch are shared with `prev`'s index (never mutated).
 */
export function carryStatIndex(prev: Record<string, StatLine>, next: Record<string, StatLine>, changed: string[]): void {
  const hit = indexCache.get(prev)
  if (!hit) return
  const map = new Map(hit.map)
  const copied = new Set<string>()
  for (const k of changed) {
    const group = k.slice(0, k.lastIndexOf('|'))
    let arr = map.get(group)
    if (!copied.has(group)) { arr = arr ? arr.slice() : []; map.set(group, arr); copied.add(group) }
    const old = prev[k]
    const i = old ? arr!.indexOf(old) : -1
    if (i >= 0) arr![i] = next[k]
    else arr!.push(next[k])
  }
  indexCache.set(next, { ...sigOf(Object.keys(next)), epoch: -1, map })
}

/** All lines for a player's season merged across teams; teamId is his current team when he played for it. */
export function playerSeasonStats(league: League, playerId: string, season: number, playoffs: boolean): StatLine | null {
  const lines = statIndex(league.statLines).get(`${season}|${playoffs ? 'p' : 'r'}|${playerId}`)
  if (!lines?.length) return null
  const current = league.players[playerId]?.teamId
  const teamId = lines.some((l) => l.teamId === current) ? current! : lines[lines.length - 1].teamId
  const out = blank(season, playoffs, playerId, teamId)
  for (const l of lines) {
    out.gp += l.gp
    out.gs += l.gs
    for (const key of SUM_KEYS) out[key] += l[key]
    for (const key of D_KEYS) out[key] = (out[key] ?? 0) + (l[key] ?? 0)
    for (const key of R_KEYS) if (l[key] !== undefined) out[key] = (out[key] ?? 0) + l[key]
    if (l.span) out.span = l.span
  }
  return out
}

export type PerGame = Record<'min' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'fgPct' | 'tpPct' | 'ftPct', number>

export function perGame(s: StatLine): PerGame {
  const g = s.gp || 1
  const pct = (m: number, a: number) => (a > 0 ? m / a : 0)
  return {
    min: s.min / g, pts: s.pts / g, reb: (s.oreb + s.dreb) / g, ast: s.ast / g, stl: s.stl / g, blk: s.blk / g,
    tov: s.tov / g, fgPct: pct(s.fgm, s.fga), tpPct: pct(s.tpm, s.tpa), ftPct: pct(s.ftm, s.fta),
  }
}

export type LeaderStat = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm' | 'fgPct' | 'tpPct' | 'ftPct' | 'drtg'
/** Stats where lower leads (defensive rating: points allowed per 100). */
export const LOWER_IS_BETTER: ReadonlySet<LeaderStat> = new Set(['drtg'])
/** DRtg leaders also need real minutes, like Basketball-Reference's qualifier (~1,500 min over 82 games). */
const DRTG_MIN_MPG = 18
const MIN_ATTEMPTS: Partial<Record<LeaderStat, ['fga' | 'tpa' | 'fta', number]>> = {
  fgPct: ['fga', 5], tpPct: ['tpa', 1.5], ftPct: ['fta', 1.5],
}

export function leaders(league: League, season: number, stat: LeaderStat, n: number): { playerId: string; value: number }[] {
  return trustStatIndex(() => leadersIn(league, season, stat, n))
}

function leadersIn(league: League, season: number, stat: LeaderStat, n: number): { playerId: string; value: number }[] {
  const teamGames: Record<string, number> = {}
  for (const g of league.games)
    if (g.season === season && !g.playoff && g.result)
      for (const id of [g.homeId, g.awayId]) teamGames[id] = (teamGames[id] ?? 0) + 1
  const minGp = 0.7 * Math.max(0, ...Object.values(teamGames))
  const ids = new Set(
    Object.values(league.statLines).filter((s) => s.season === season && !s.playoffs).map((s) => s.playerId),
  )
  const rows: { playerId: string; value: number }[] = []
  for (const id of ids) {
    const s = playerSeasonStats(league, id, season, false)!
    if (s.gp < minGp || s.gp === 0) continue
    const att = MIN_ATTEMPTS[stat]
    if (att && s[att[0]] / s.gp < att[1]) continue
    if (stat === 'drtg') {
      const v = drtgOf(s)
      if (v !== null && s.min / s.gp >= DRTG_MIN_MPG) rows.push({ playerId: id, value: v })
      continue
    }
    const pg = perGame(s)
    const value = stat === 'tpm' ? s.tpm / s.gp : pg[stat as keyof PerGame]
    rows.push({ playerId: id, value })
  }
  const dir = LOWER_IS_BETTER.has(stat) ? -1 : 1
  return rows.sort((a, b) => dir * (b.value - a.value)).slice(0, n)
}
