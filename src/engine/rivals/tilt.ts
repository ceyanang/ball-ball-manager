import { memo } from '../gm/cache'
import { Rng } from '../rng'
import type { League, Player } from '../types'

/** Completed seasons (before this one) each player has appeared for `teamId`, from one pass over the stat lines for every team. */
export function tenureMap(l: League, teamId: string): Map<string, number> {
  // Only finished seasons count and they never change, so one result per team serves the whole season.
  const all = memo(l, 'tenure:all', `${l.season}|${l.history.length}`, () => tenureMaps(l))
  return all.get(teamId) ?? EMPTY_TENURE
}

const EMPTY_TENURE: Map<string, number> = new Map()

function tenureMaps(l: League): Map<string, Map<string, number>> {
  const seen = new Map<string, Map<string, Set<number>>>()
  for (const s of Object.values(l.statLines)) {
    if (s.playoffs || s.gp <= 0 || s.season >= l.season) continue
    let byPlayer = seen.get(s.teamId)
    if (!byPlayer) seen.set(s.teamId, (byPlayer = new Map()))
    let set = byPlayer.get(s.playerId)
    if (!set) byPlayer.set(s.playerId, (set = new Set()))
    set.add(s.season)
  }
  return new Map([...seen].map(([teamId, byPlayer]) => [teamId, new Map([...byPlayer].map(([id, set]) => [id, set.size] as [string, number]))]))
}

/** Vets (3+ seasons with the team) burst in rival games (+1); rookies and new arrivals struggle (−1). A founding league has no tenure yet (0). */
export function tiltFor(l: League, p: Player, tenure: Map<string, number>): -1 | 0 | 1 {
  if (l.history.length === 0) return 0
  const n = tenure.get(p.id) ?? 0
  return n >= 3 ? 1 : n === 0 ? -1 : 0
}

export const rivalTilt = (l: League, p: Player, teamId: string): -1 | 0 | 1 => tiltFor(l, p, tenureMap(l, teamId))

/**
 * One on/off night per player for a rival game: normal(tilt × tiltScale, sd). Drawn from a private Rng seeded off a
 * read-only look at the shared one, so the shared stream (and every later game) is exactly what it would have been.
 */
export function drawRivalForms(rng: Rng, tilts: Record<string, number>, tiltScale: number, sd: number): Record<string, number> {
  const own = Rng.fromSeed((rng.state.s ^ 0x9e3779b9) >>> 0)
  return Object.fromEntries(Object.entries(tilts).map(([id, t]) => [id, own.normal(t * tiltScale, sd)]))
}
