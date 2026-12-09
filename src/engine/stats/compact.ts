import type { League, Player, StatLine } from '../types'
import { dropStatIndex, statKey } from './stats'

/**
 * Long saves drag because every retired player keeps one stat line per season and one badge tally per season, forever.
 * Two seasons after a player retires, and only if nothing else in the league leans on his season-by-season detail,
 * his stat lines fold into one line per team (`span`) and his badge tallies are dropped. Career totals, records,
 * awards, the Hall of Fame and retired jerseys are all decided at retirement or kept in their own books, so they never
 * read the detail again. The Player stays (names link from awards, news and history); only the heavy data goes.
 */
export const COMPACT_AFTER = 2

const SUM_KEYS = ['gp', 'gs', 'min', 'pts', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'pm', 'dfga', 'dfgm', 'stops', 'dPoss', 'dOppPts', 'dScPoss'] as const

/** The season he retired in; older saves did not store it, so it is read off his last rating entry (written the offseason he aged). */
export function retiredSeasonOf(p: Player): number {
  if (p.retiredSeason !== undefined) return p.retiredSeason
  const last = p.ratingHistory[p.ratingHistory.length - 1]
  return last ? last.season - 1 : 0
}

/** Every player id mentioned in the record books (league and teams). */
function recordHolders(l: League): Set<string> {
  const ids = new Set<string>()
  const books = [l.records.league, ...Object.values(l.records.teams)]
  for (const book of books)
    for (const scope of Object.values(book))
      for (const e of Object.values(scope)) {
        for (let h: { playerId: string; prev?: unknown } | null | undefined = e; h; h = h.prev as typeof h) ids.add(h.playerId)
      }
  return ids
}

/** Retired players whose season detail is no longer needed. */
export function compactableIds(l: League): Set<string> {
  const keep = recordHolders(l)
  for (const h of l.hof) keep.add(h.playerId)
  for (const j of l.retiredJerseys) keep.add(j.playerId)
  for (const c of l.pastCareers) keep.add(c.playerId)
  for (const id of l.favoritePlayerIds) keep.add(id)
  if (l.career) keep.add(l.career.playerId)
  const out = new Set<string>()
  for (const p of Object.values(l.players))
    if (p.retired && !p.careerBuild && !keep.has(p.id) && l.season >= retiredSeasonOf(p) + COMPACT_AFTER) out.add(p.id)
  return out
}

function fold(lines: StatLine[]): StatLine {
  lines.sort((a, b) => a.season - b.season)
  const last = lines[lines.length - 1]
  const out: StatLine = { ...last, gp: 0, gs: 0, min: 0, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0 }
  delete out.dfga; delete out.dfgm; delete out.stops; delete out.dPoss; delete out.dOppPts; delete out.dScPoss
  let seasons = 0
  for (const s of lines) {
    for (const k of SUM_KEYS) if (s[k] !== undefined) (out as unknown as Record<string, number>)[k] = ((out as unknown as Record<string, number | undefined>)[k] ?? 0) + (s[k] as number)
    seasons += s.span?.seasons ?? 1
  }
  out.span = { from: lines[0].span?.from ?? lines[0].season, to: last.season, seasons }
  return out
}

/** Folds the stat lines and drops the badge tallies of every compactable retired player. Returns how many players were compacted. */
export function compactRetired(l: League): number {
  const ids = compactableIds(l)
  if (!ids.size) return 0
  const groups = new Map<string, { keys: string[]; lines: StatLine[] }>()
  for (const k in l.statLines) {
    const s = l.statLines[k]
    if (!ids.has(s.playerId)) continue
    const g = `${s.playerId}|${s.playoffs ? 'p' : 'r'}|${s.teamId}`
    const e = groups.get(g)
    if (e) { e.keys.push(k); e.lines.push(s) } else groups.set(g, { keys: [k], lines: [s] })
  }
  let changed = 0
  for (const { keys, lines } of groups.values()) {
    if (keys.length === 1) continue
    const merged = fold(lines)
    for (const k of keys) delete l.statLines[k]
    l.statLines[statKey(merged.season, merged.playoffs, merged.playerId, merged.teamId)] = merged
    changed++
  }
  for (const k in l.badgeTally) if (ids.has(l.badgeTally[k].playerId)) { delete l.badgeTally[k]; changed++ }
  if (changed) dropStatIndex(l.statLines)
  return changed ? ids.size : 0
}
