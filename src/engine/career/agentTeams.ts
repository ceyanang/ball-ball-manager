import { capProblem, teamPlayers } from '../gm/cap'
import { askSalary, standingsOf, strengthOrder } from '../gm/value'
import { ovrOf } from './careerOvr'
import type { League, Player } from '../types'
import type { ReasonId, TeamLabel } from './types'

export const LABEL_TEXT: Record<TeamLabel, string> = { rebuilding: 'Rebuilding', competitive: 'Competitive', contender: 'Contender' }

/** Strength rank as a 0 (best) .. 1 (worst) fraction. */
const rankFrac = (l: League, teamId: string): number => {
  const order = strengthOrder(l)
  return order.indexOf(teamId) / Math.max(1, order.length - 1)
}

/** Rebuilding / Competitive / Contender: strength alone early, blended 50/50 with the record once a team has 10 games. */
export function teamLabel(l: League, teamId: string): TeamLabel {
  let score = 1 - rankFrac(l, teamId)
  if (l.phase === 'regular') {
    const row = standingsOf(l).find((r) => r.teamId === teamId)
    if (row && row.w + row.l >= 10) score = 0.5 * score + 0.5 * row.pct
  }
  return score >= 2 / 3 ? 'contender' : score < 1 / 3 ? 'rebuilding' : 'competitive'
}

const TEXT: Record<ReasonId, string> = {
  needsRole: 'Needs a player at your spot — the role is open.',
  buildAround: 'Planning a major overhaul with you at the centre.',
  vetForKids: 'Wants a veteran to lead a young roster.',
  contenderPiece: 'A contender that sees you as the missing piece.',
}

/** Why a team would want him, deterministic from league state; null when it has no reason. */
export function suitorReason(l: League, teamId: string, p: Player): { id: ReasonId; text: string } | null {
  const label = teamLabel(l, teamId)
  const roster = teamPlayers(l, teamId).filter((q) => q.id !== p.id)
  const mine = ovrOf(p)
  const top8 = [...roster].sort((a, b) => ovrOf(b) - ovrOf(a)).slice(0, 8)
  const pick = (id: ReasonId) => ({ id, text: TEXT[id] })
  if (!top8.some((q) => q.pos === p.pos && ovrOf(q) >= mine - 4)) return pick('needsRole')
  if (label !== 'contender' && !capProblem(l, teamId, { addSalary: askSalary(l, p), addCount: 1 })) return pick('buildAround')
  const avgAge = roster.reduce((a, q) => a + q.age, 0) / Math.max(1, roster.length)
  if (label === 'rebuilding' && avgAge < 24 && p.age >= 27) return pick('vetForKids')
  if (label === 'contender' && top8.filter((q) => ovrOf(q) > mine).length < 6) return pick('contenderPiece')
  return null
}
