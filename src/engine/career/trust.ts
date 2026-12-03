import { impactScore } from './impact'
import { rescaleMinutes, suggestedMinutes, coachRotation, SLOT_IDX, type CoachOpts } from '../sim/rotation'
import { GAMES_PER_SEASON, TEAM_MINUTES } from '../constants'
import { ovrOf } from './careerOvr'
import type { BoxLine, Game, League, Player, Rotation } from '../types'
import type { CareerState } from './types'

/**
 * MyCareer coach trust: how much the coach believes in him decides his role, and so his minutes. Trust drifts toward a
 * baseline built from how he rates against the players ahead of him, and moves a little with every game he plays
 * better or worse than his own recent average (graded by `impactScore`, which values defense, passing and rebounding
 * about as much as scoring). Roles change slowly (hysteresis) and a young player is brought along.
 * Never edits ratings; only the minutes plan and the starting five read it. Deterministic (no randomness).
 */

export type RoleId = 'deepBench' | 'rotation' | 'sixthMan' | 'starter' | 'star'

export interface RoleInfo {
  id: RoleId; label: string; emoji: string
  /** The trust range this role covers. */
  trust: [number, number]
  /** Minutes per game the coach plans inside the role (low end of the trust band to the high end). */
  band: [number, number]
}

export const ROLE_INFO: Record<RoleId, RoleInfo> = {
  deepBench: { id: 'deepBench', label: 'Deep bench', emoji: '🪑', trust: [0, 25], band: [3, 8] },
  rotation: { id: 'rotation', label: 'Rotation player', emoji: '🔄', trust: [25, 50], band: [12, 20] },
  sixthMan: { id: 'sixthMan', label: 'Sixth man', emoji: '⚡', trust: [50, 68], band: [20, 26] },
  starter: { id: 'starter', label: 'Starter', emoji: '⭐', trust: [68, 85], band: [28, 34] },
  star: { id: 'star', label: 'Franchise star', emoji: '👑', trust: [85, 100], band: [32, 37] },
}
export const ROLE_ORDER: RoleId[] = ['deepBench', 'rotation', 'sixthMan', 'starter', 'star']

/** Tunables. */
export const TRUST = {
  start: 40, startTop10: 45, startSecondRound: 35,
  /** A role change needs trust this far past the boundary... */
  margin: 3,
  /** ...and the current role held this many games. */
  minHold: 5,
  /** Rookie guard: under this age, until this many games in, the role is judged on trust capped here. */
  rookieAge: 22, rookieGames: GAMES_PER_SEASON + Math.round((25 * GAMES_PER_SEASON) / 82), rookieCap: 62,
  /** Development floor: if his trailing average sits under `floorBelow`, the plan gives him at least `floorMin`. */
  floorBelow: 12, floorMin: 13, floorWindow: 8,
  recentGames: 10, aheadN: 2,
  /** Per game: pull toward the baseline, and the form kick (scaled impact gap vs his average, clamped). */
  pull: 0.1, formGain: 0.4, formMax: 3,
  /** Baseline: `anchor` + this per OVR he is ahead of (or behind) the players ahead of him. */
  ovrGain: 4, baseMin: 20, baseMax: 90,
  /** Baseline centre: where trust settles when he rates level with the coach's fifth-best other player. */
  anchor: 50, refRank: 5,
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export type Trust = NonNullable<CareerState['trust']>

/** The role a trust score points at (before hysteresis). */
export function roleAt(trust: number): RoleId {
  let r: RoleId = 'deepBench'
  for (const id of ROLE_ORDER) if (trust >= ROLE_INFO[id].trust[0]) r = id
  return r
}

/** Trust as the coach uses it for roles: a young player is capped until he has been around a while. */
export function effectiveTrust(score: number, age: number, games: number): number {
  return age < TRUST.rookieAge && games < TRUST.rookieGames ? Math.min(score, TRUST.rookieCap) : score
}

function startScore(p: Player | undefined): number {
  const d = p?.draft
  if (!d) return TRUST.start
  if (d.round >= 2) return TRUST.startSecondRound
  return d.pick <= 10 ? TRUST.startTop10 : TRUST.start
}

/** His trust record, created lazily (old saves, or his first game). */
export function ensureTrust(l: League): Trust | null {
  const c = l.career
  if (!c) return null
  if (!c.trust) {
    const p = l.players[c.playerId]
    const score = startScore(p)
    c.trust = { score, role: roleAt(score), sinceGames: 0, recent: [], recentMin: [], games: 0, teamId: p?.teamId ?? undefined }
  }
  return c.trust
}

/** Read-only view (never writes the save). */
function peek(l: League): Trust | null {
  const c = l.career
  if (!c) return null
  if (c.trust) return c.trust
  const p = l.players[c.playerId]
  const score = startScore(p)
  return { score, role: roleAt(score), sinceGames: 0, recent: [], recentMin: [], games: 0 }
}

export const trustOf = (l: League): number => peek(l)?.score ?? TRUST.start
export const roleOf = (l: League): RoleId => peek(l)?.role ?? 'rotation'

/** Whether a rookie guard is holding his role back right now. */
export function rookieGuardOn(l: League): boolean {
  const c = l.career, t = peek(l)
  const p = c && l.players[c.playerId]
  return !!p && !!t && p.age < TRUST.rookieAge && (t.games ?? 0) < TRUST.rookieGames
}

/** Planned minutes per game for the role at this trust (smooth inside the band). */
export function targetMinutes(role: RoleId, score: number): number {
  const r = ROLE_INFO[role]
  const pos = clamp((score - r.trust[0]) / (r.trust[1] - r.trust[0]), 0, 1)
  return r.band[0] + pos * (r.band[1] - r.band[0])
}

/** The minutes the coach will plan for him (development floor included). Injury is not considered here. */
export function expectedMinutes(l: League): number {
  const t = peek(l), c = l.career
  const p = c && l.players[c.playerId]
  if (!t || !p) return ROLE_INFO.rotation.band[0]
  const eff = effectiveTrust(t.score, p.age, t.games ?? 0)
  let m = targetMinutes(t.role, eff)
  const recent = t.recentMin.slice(-TRUST.floorWindow)
  if (recent.length && avg(recent) < TRUST.floorBelow) m = Math.max(m, TRUST.floorMin)
  if (t.role !== 'starter' && t.role !== 'star') m = Math.min(m, 30)
  return Math.round(m * 10) / 10
}

/** Teammates he is measured against: same or adjacent position, healthy or not, best first. */
function peersOf(l: League, p: Player): Player[] {
  return Object.values(l.players)
    .filter((q) => q.teamId === p.teamId && q.id !== p.id && !q.retired && Math.abs(SLOT_IDX[q.pos] - SLOT_IDX[p.pos]) <= 1)
    .sort((a, b) => ovrOf(b) - ovrOf(a))
}

/** Win share of his team this regular season, once it has played enough games to mean something. */
function teamPct(l: League, teamId: string): number | null {
  let w = 0, n = 0
  for (const g of l.games) {
    if (g.season !== l.season || g.playoff !== null || !g.result) continue
    if (g.homeId !== teamId && g.awayId !== teamId) continue
    n++
    if ((g.homeId === teamId) === (g.result.homeScore > g.result.awayScore)) w++
  }
  return n >= 12 ? w / n : null
}

export interface Baseline { baseline: number; gap: number; ahead: Player[]; context: number }

/** Where trust wants to settle: how he rates against the players ahead of him, nudged by the team's standing. */
export function baselineOf(l: League): Baseline | null {
  const c = l.career
  const p = c && l.players[c.playerId]
  if (!p || !p.teamId) return null
  const mine = ovrOf(p)
  const peers = peersOf(l, p)
  // The players directly in front of him on the depth chart (the two nearest above him), not the whole top of the roster.
  const ahead = peers.filter((q) => ovrOf(q) > mine).slice(-TRUST.aheadN).reverse()
  // The yardstick is the fifth-best other player on the roster (any position): stacked rosters made 'the two above me' unreachable.
  const mates = Object.values(l.players).filter((q) => q.teamId === p.teamId && q.id !== p.id && !q.retired).map(ovrOf).sort((a, b) => b - a)
  const ref = mates.length ? mates[Math.min(TRUST.refRank, mates.length) - 1] : mine
  const gap = mine - ref
  const pct = teamPct(l, p.teamId)
  const context = pct === null ? 0 : pct >= 0.575 ? -4 : pct <= 0.425 ? 6 : 0
  return { baseline: clamp(TRUST.anchor + TRUST.ovrGain * gap + context, TRUST.baseMin, TRUST.baseMax), gap, ahead, context }
}

/**
 * One role step toward where his trust points, only when trust is `margin` past the boundary and the current role has
 * been held `minHold` games.
 */
export function stepRole(role: RoleId, eff: number, sinceGames: number): RoleId {
  if (sinceGames < TRUST.minHold) return role
  const i = ROLE_ORDER.indexOf(role)
  const up = ROLE_ORDER[i + 1], here = ROLE_INFO[role]
  if (up && eff >= ROLE_INFO[up].trust[0] + TRUST.margin) return up
  if (i > 0 && eff <= here.trust[0] - TRUST.margin) return ROLE_ORDER[i - 1]
  return role
}

/**
 * Called once for every game he plays (inside the committed day's sim — pause/preview attempts run on discarded
 * clones), after his box line is final. Updates trust, role and `lastGame`.
 */
export function recordTrustGame(l: League, line: BoxLine, game: Pick<Game, 'id'>): void {
  const c = l.career
  const p = c && l.players[c.playerId]
  if (!c || !p) return
  const t = ensureTrust(l)!
  t.games = (t.games ?? 0) + 1
  // A new team means a new coach: trust eases back toward the default.
  if (p.teamId && t.teamId && p.teamId !== t.teamId) {
    t.score = clamp(t.score * 0.5 + TRUST.start * 0.5, 0, 100)
    t.sinceGames = 0
  }
  t.teamId = p.teamId ?? t.teamId
  const gs = impactScore(line)
  const average = t.recent.length ? avg(t.recent) : null
  const before = t.score
  const roleThen = t.role
  const b = baselineOf(l)
  const base = b ? b.baseline : TRUST.start
  const form = average === null ? 0 : clamp(TRUST.formGain * (gs - average), -TRUST.formMax, TRUST.formMax)
  t.score = clamp(t.score + TRUST.pull * (base - t.score) + form, 0, 100)
  t.recent = [...t.recent, Math.round(gs * 10) / 10].slice(-TRUST.recentGames)
  t.recentMin = [...t.recentMin, Math.round(line.min * 10) / 10].slice(-TRUST.floorWindow)
  t.sinceGames++
  const next = stepRole(t.role, effectiveTrust(t.score, p.age, t.games), t.sinceGames)
  if (next !== t.role) { t.role = next; t.sinceGames = 0 }
  c.lastGame = {
    gameId: game.id, min: line.min, pts: line.pts, reb: line.oreb + line.dreb, ast: line.ast, stl: line.stl, blk: line.blk, pm: line.pm, dfga: line.dfga, dfgm: line.dfgm,
    gameScore: Math.round(gs * 10) / 10, average: average === null ? null : Math.round(average * 10) / 10,
    role: roleThen, trustDelta: Math.round((t.score - before) * 10) / 10,
  }
}

/** How the coach sets up tonight's depth chart for him (starts only as Starter/Star). */
export function careerCoachOpts(l: League): CoachOpts | undefined {
  const c = l.career
  if (!c || c.status !== 'active') return undefined
  const r = roleOf(l)
  return { followedId: c.playerId, starts: r === 'starter' || r === 'star' }
}

/**
 * The minutes plan for tonight: the coach's suggested minutes with his share set from his role, the rest rescaled so
 * the team still plays exactly 240. Returns undefined when he is not in the active group (hurt).
 */
export function trustMinutes(l: League, rot: Rotation): Record<string, number> | undefined {
  const c = l.career
  if (!c) return undefined
  const id = c.playerId
  const active = [...rot.starters, ...rot.bench]
  if (!active.includes(id)) return undefined
  const base = suggestedMinutes(rot, l.players)
  let target = clamp(Math.round(expectedMinutes(l)), 0, 40)
  if (!rot.starters.includes(id)) target = Math.min(target, 30)
  const others = active.filter((x) => x !== id)
  const sumO = others.reduce((s, x) => s + (base[x] ?? 0), 0)
  const scale = sumO > 0 ? (TEAM_MINUTES - target) / sumO : 0
  const plan: Record<string, number> = { [id]: target }
  for (const x of others) plan[x] = (base[x] ?? 0) * scale
  return rescaleMinutes(rot, l.players, plan)
}

/** The user team's coach rotation for tonight in a career league: trust-aware starters and minutes. */
export function careerCoachRotation(l: League, roster: Player[]): Rotation {
  const opts = careerCoachOpts(l)
  if (!opts || !roster.some((p) => p.id === opts.followedId)) return coachRotation(roster)
  const rot = coachRotation(roster, opts)
  const minutes = trustMinutes(l, rot)
  return minutes ? { ...rot, minutes } : rot
}

export interface NextRole { next: RoleId | null; needs: number; reasons: string[] }

/** Plain-English "what would earn me the next role": trust still needed and why it is (not) moving. */
export function nextRoleNeeds(l: League): NextRole {
  const c = l.career, t = peek(l)
  const p = c && l.players[c.playerId]
  if (!c || !t || !p) return { next: null, needs: 0, reasons: [] }
  const i = ROLE_ORDER.indexOf(t.role)
  const next = ROLE_ORDER[i + 1] ?? null
  const eff = effectiveTrust(t.score, p.age, t.games ?? 0)
  const needs = next ? Math.max(0, Math.ceil(ROLE_INFO[next].trust[0] + TRUST.margin - eff)) : 0
  const reasons: string[] = []
  if (rookieGuardOn(l)) reasons.push('Rookie: coach is bringing you along')
  const b = baselineOf(l)
  if (b) {
    const mine = Math.round(ovrOf(p))
    if (b.ahead.length) {
      const best = b.ahead[0]
      const d = Math.round(ovrOf(best)) - mine
      reasons.push(d >= 1 ? `${d} OVR behind the ${best.pos === p.pos ? 'starting ' : ''}${best.pos}` : `Neck and neck with the ${best.pos}`)
    } else reasons.push('Nobody at your spot out-rates you')
    if (b.context > 0) reasons.push('Team is losing: the coach is open to new faces')
    else if (b.context < 0) reasons.push('Team is winning: the coach sticks with the vets')
  }
  const g = c.lastGame
  if (g && g.average !== null) {
    const d = Math.round(g.gameScore - g.average)
    if (d >= 2) reasons.push(`Playing well: +${d} impact over your average`)
    else if (d <= -2) reasons.push(`Quiet night: ${d} impact under your average`)
  }
  if (t.sinceGames < TRUST.minHold && next) reasons.push('Coach wants to see you hold this role a few more games')
  return { next, needs, reasons }
}
