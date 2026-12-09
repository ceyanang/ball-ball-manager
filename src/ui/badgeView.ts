import { BADGE_IDS, BADGES, type BadgeId, type BadgeTier } from '../engine/badges/catalog'
import type { PlayerBadges } from '../engine/badges/budget'
import { seasonScores, type SeasonScores } from '../engine/badges/score'
import { TALLY_ZONES } from '../engine/badges/tally'
import type { ShotZone } from '../engine/sim/game'
import type { League, Player } from '../engine/types'

/** Up to `n` badges, highest tier first, then catalog order. */
export function topBadges(b: PlayerBadges, n = 3): { id: BadgeId; tier: BadgeTier }[] {
  return BADGE_IDS.flatMap((id) => (b.held[id] ? [{ id, tier: b.held[id]! }] : []))
    .sort((a, c) => c.tier - a.tier || BADGE_IDS.indexOf(a.id) - BADGE_IDS.indexOf(c.id))
    .slice(0, n)
}

const scoreCache = new WeakMap<object, Map<number, SeasonScores>>()
/** Season scores, cached per tally object (a new league state gets fresh numbers). */
function scoresFor(l: League, season: number): SeasonScores {
  let m = scoreCache.get(l.badgeTally)
  if (!m) scoreCache.set(l.badgeTally, (m = new Map()))
  if (!m.has(season)) m.set(season, seasonScores(l, season))
  return m.get(season)!
}

/** Why he holds a badge: his best recent showing in it ("Top 8% in tightly contested 3P% (S3)"), else when he earned it, else college reputation. */
export function badgeWhy(l: League, p: Player, id: BadgeId): string {
  const seasons = [...new Set(Object.values(l.badgeTally).filter((t) => t.playerId === p.id && !t.span).map((t) => t.season))].sort((a, b) => b - a)
  for (const s of seasons) {
    const x = scoresFor(l, s)[p.id]?.[id]
    if (x) return `Top ${Math.max(1, Math.round(100 - x.pct))}% in ${BADGES[id].earn.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())} (S${s})`
  }
  const since = p.badges?.since?.[id]
  return since ? `Earned from his results in season ${since.season}` : 'College reputation'
}

export const ZONE_LABEL: Record<ShotZone, string> = {
  layup: 'Layups', driveDunk: 'Driving dunks', standDunk: 'Standing dunks', close: 'Close', post: 'Post', mid: 'Mid-range', three: 'Three',
}

export interface ZoneSplit { zone: ShotZone; fgm: number; fga: number; pct: number | null; astPct: number | null }
export interface ZoneSplits { zones: ZoneSplit[]; clutch: { fgm: number; fga: number; pct: number | null } }

/** Shot-zone splits for a player from the badge tally (a season or the career; regular season or playoffs). */
export function zoneSplits(l: League, playerId: string, season: number | 'career', playoffs: boolean): ZoneSplits {
  const ts = Object.values(l.badgeTally).filter((t) => t.playerId === playerId && t.playoffs === playoffs && (season === 'career' || (t.season === season && !t.span)))
  const zones = TALLY_ZONES.map((zone) => {
    let fgm = 0, fga = 0, ast = 0
    for (const t of ts) { fgm += t.zone[zone].fgm; fga += t.zone[zone].fga; ast += t.zone[zone].astM }
    return { zone, fgm, fga, pct: fga ? fgm / fga : null, astPct: fgm ? ast / fgm : null }
  })
  let cm = 0, ca = 0
  for (const t of ts) { cm += t.clutchM; ca += t.clutchA }
  return { zones, clutch: { fgm: cm, fga: ca, pct: ca ? cm / ca : null } }
}

/** Seasons with a tally for this player, newest first. */
export function seasonsWithTally(l: League, playerId: string, playoffs: boolean): number[] {
  return [...new Set(Object.values(l.badgeTally).filter((t) => t.playerId === playerId && t.playoffs === playoffs && !t.span).map((t) => t.season))].sort((a, b) => b - a)
}

/** NEW: gained this season (in-season checks) or in the offseason that opened it. */
export function isNewBadge(l: League, playerId: string, id: BadgeId): boolean {
  return l.badgeEvents.some((e) => e.playerId === playerId && e.id === id)
}

/**
 * A team's shot-zone splits for a season: each player's season tally counted at his share of games for this team
 * (exact unless he was traded mid-season).
 */
export function teamZoneSplits(l: League, teamId: string, season: number): ZoneSplits {
  const zones = TALLY_ZONES.map((zone) => ({ zone, fgm: 0, fga: 0, ast: 0 }))
  let cm = 0, ca = 0
  for (const s of Object.values(l.statLines)) {
    if (s.season !== season || s.playoffs || s.teamId !== teamId || !s.gp) continue
    const t = l.badgeTally[`${season}:r:${s.playerId}`]
    if (!t || !t.games || t.span) continue
    const w = Math.min(1, s.gp / t.games)
    zones.forEach((z) => { z.fgm += t.zone[z.zone].fgm * w; z.fga += t.zone[z.zone].fga * w; z.ast += t.zone[z.zone].astM * w })
    cm += t.clutchM * w; ca += t.clutchA * w
  }
  return {
    zones: zones.map((z) => ({ zone: z.zone, fgm: Math.round(z.fgm), fga: Math.round(z.fga), pct: z.fga ? z.fgm / z.fga : null, astPct: z.fgm ? z.ast / z.fgm : null })),
    clutch: { fgm: Math.round(cm), fga: Math.round(ca), pct: ca ? cm / ca : null },
  }
}
