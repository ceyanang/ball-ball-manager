import { ovrOf } from '../../../engine/career/careerOvr'
import { ROLE_INFO, ROLE_ORDER, TRUST, roleAt, type RoleId } from '../../../engine/career/trust'
import type { GameSp } from '../../../engine/career/training'
import { SLOT_IDX } from '../../../engine/sim/rotation'
import type { League, Player } from '../../../engine/types'

/** Pure view helpers for the MyCareer role / minutes / "your game" UI. */

/** "+2 played" style chips for what one game paid in SP (base first, then each bonus). */
export function spChips(sp: Pick<GameSp, 'base' | 'minutes' | 'perf' | 'moments'>): string[] {
  const out = [`+${sp.base} played`]
  if (sp.minutes) out.push(`+${sp.minutes} ${sp.minutes > 1 ? 'big' : 'solid'} minutes`)
  if (sp.perf) out.push(`+${sp.perf} beat your average`)
  if (sp.moments) out.push(`+${sp.moments} big moments`)
  return out
}

/** Trust change as a short arrow label: "▲2", "▼1.5" or "–" when it barely moved. */
export function trustArrow(delta: number): string {
  const r = Math.round(Math.abs(delta) * 10) / 10
  if (r < 0.1) return '–'
  return `${delta > 0 ? '▲' : '▼'}${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)}`
}

/** "🔁 Rotation player · 17 min · trust ▲2" */
export function roleLine(role: RoleId, min: number, delta: number): string {
  const r = ROLE_INFO[role]
  return `${r.emoji} ${r.label} · ${Math.round(min)} min · trust ${trustArrow(delta)}`
}

/** How the impact score compared with his own average: label plus a tone for colouring. */
export function versusAverage(gameScore: number, average: number | null): { label: string; tone: 'up' | 'down' | 'flat' } {
  if (average === null) return { label: 'first game on the books', tone: 'flat' }
  const d = Math.round((gameScore - average) * 10) / 10
  if (Math.abs(d) < 0.5) return { label: `right at your ${average.toFixed(1)} average`, tone: 'flat' }
  return { label: `${d > 0 ? '+' : ''}${d.toFixed(1)} vs your ${average.toFixed(1)} average`, tone: d > 0 ? 'up' : 'down' }
}

/** Trust values where each role above Deep bench begins (the ticks on the trust meter). */
export const ROLE_MARKS: number[] = ROLE_ORDER.slice(1).map((id) => ROLE_INFO[id].trust[0])

/** "12-20 min" band label. */
export const bandText = (role: RoleId): string => `${ROLE_INFO[role].band[0]}–${ROLE_INFO[role].band[1]} min`

/** The role he is likely to land in on a team: his OVR against the two nearest players above him at his spot. */
export function projectRole(l: League, p: Player, teamId: string): RoleId {
  const peers = Object.values(l.players)
    .filter((q) => q.teamId === teamId && q.id !== p.id && !q.retired && Math.abs(SLOT_IDX[q.pos] - SLOT_IDX[p.pos]) <= 1)
    .sort((a, b) => ovrOf(b) - ovrOf(a))
  const mine = ovrOf(p)
  const ahead = peers.filter((q) => ovrOf(q) > mine).slice(-TRUST.aheadN)
  const ref = ahead.length ? ahead.reduce((s, q) => s + ovrOf(q), 0) / ahead.length : peers.length ? ovrOf(peers[0]) : mine
  const base = Math.max(TRUST.baseMin, Math.min(TRUST.baseMax, TRUST.start + TRUST.ovrGain * (mine - ref)))
  return roleAt(base)
}

/** His OVR at the start of each season (oldest first) plus today's, for a "growth by season" row. */
export function ovrBySeason(p: Player, season: number): { season: number; ovr: number }[] {
  const rows = p.ratingHistory.filter((h) => h.season < season).map((h) => ({ season: h.season, ovr: h.ovr }))
  return [...rows, { season, ovr: ovrOf(p) }].slice(-6)
}
