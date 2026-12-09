import type { League, StatLine } from '../types'
import { seasonStatPoints } from './awards'
import { teamStint } from './jerseys'

export interface PrimePortrait {
  /** The season he peaked: top OVR, ties broken by his best stat line. */
  season: number
  /** His age that season (his age at retirement counted back). */
  age: number
  /** The team he had the most success with (titles, then team-only score), or null with no games. */
  teamId: string | null
  jersey: number
}

/** A Hall of Fame portrait: the player in his prime, in the colours and number of his most successful team. */
export function primePortrait(l: League, playerId: string, own?: StatLine[]): PrimePortrait | null {
  const p = l.players[playerId]
  if (!p) return null
  const mine = own ?? Object.values(l.statLines).filter((s) => s.playerId === playerId)
  const lines = mine.filter((s) => !s.playoffs && s.gp > 0)
  const statBySeason = new Map<number, number>()
  for (const s of lines) statBySeason.set(s.season, (statBySeason.get(s.season) ?? 0) + seasonStatPoints(s))
  const seasons = new Map<number, number>() // season → OVR (stat-only years count as 0)
  for (const h of p.ratingHistory) seasons.set(h.season, Math.max(seasons.get(h.season) ?? 0, h.ovr))
  for (const s of statBySeason.keys()) if (!seasons.has(s)) seasons.set(s, 0)
  if (!seasons.size) return null
  const [season] = [...seasons.entries()].sort((a, b) => b[1] - a[1] || (statBySeason.get(b[0]) ?? 0) - (statBySeason.get(a[0]) ?? 0) || a[0] - b[0])[0]
  const last = Math.max(...seasons.keys())
  const age = Math.max(19, p.age - (last - season))
  const teamIds = [...new Set(lines.map((s) => s.teamId))].filter((t) => l.teams[t]).sort()
  const best = teamIds
    .map((t) => ({ t, ...teamStint(l, playerId, t, mine) }))
    .sort((a, b) => b.titles - a.titles || b.score - a.score)[0]
  const teamId = best?.t ?? null
  const honored = teamId ? l.retiredJerseys.find((j) => j.teamId === teamId && j.playerId === playerId) : undefined
  return { season, age, teamId, jersey: honored?.number ?? p.jersey }
}

/** Portraits for many players with one pass over the stat lines (the Hall of Fame screen). */
export function primePortraits(l: League, playerIds: string[]): Map<string, PrimePortrait | null> {
  const want = new Set(playerIds)
  const byPlayer = new Map<string, StatLine[]>()
  for (const s of Object.values(l.statLines)) {
    if (!want.has(s.playerId)) continue
    const arr = byPlayer.get(s.playerId)
    if (arr) arr.push(s)
    else byPlayer.set(s.playerId, [s])
  }
  return new Map(playerIds.map((id) => [id, primePortrait(l, id, byPlayer.get(id) ?? [])]))
}
