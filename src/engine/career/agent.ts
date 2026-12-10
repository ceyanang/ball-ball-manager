import { capProblem, tradesOpen } from '../gm/cap'
import { askSalary, playerValue, standingsOf } from '../gm/value'
import type { Rng } from '../rng'
import { suitorReason, teamLabel, projectRole } from './agentTeams'
import { clamp } from '../stories/state'
import { buzzOf, fanOf } from '../stories/sentiment'
import { ensureTrust } from './trust'
import type { League, Player } from '../types'
import type { AgentState, Suitor, TeamLabel } from './types'
import type { RoleId } from './trust'

/** Tunables for the Agent. */
export const AGENT = {
  /** Days before he can make another request after one resolves / after a denial. */
  cooldown: 21, deniedCooldown: 35,
  /** What a granted star request / any other granted request costs him. */
  starCost: { trust: 8, fans: 6 }, plainCost: { trust: 4 },
  deniedMorale: -4,
  /** Weekly trade-chance multiplier while he has declared himself available. */
  availableOdds: 2.5,
  /** Offers he gets to choose from. */
  offersMax: 3,
  /** Loyalty: extra pay at full stardom, trade-chance multiplier and the rank (0-based) it protects. */
  loyalPay: 0.08, loyalTrade: 0.25, loyalRank: 6,
  /** Retracting loyalty costs this much trust and fan buzz. */
  retractTrust: 3, retractFans: 5,
}

const followed = (l: League): Player => l.players[l.career!.playerId]

/** The Agent state, created empty on first use (missing on older saves = no loyalty, no request). */
export function agentOf(l: League): AgentState {
  const c = l.career!
  return (c.agent ??= { loyal: null })
}

/** 0..1: 1 for a franchise star by coach trust, otherwise from how much the fans love him. */
export function stardomOf(l: League, p: Player): number {
  if (l.career?.trust?.role === 'star') return 1
  return clamp((fanOf(l, p.id) - 20) / 60, 0, 1)
}

/** A star by role, or by the fans. */
export const isStar = (l: League, p: Player): boolean => l.career?.trust?.role === 'star' || stardomOf(l, p) >= 0.8

/** A pending trade choice stops the calendar, like a contract choice does. */
export const agentWaiting = (l: League): boolean => !!l.career?.agent?.tradeOffers?.length

/** Why the Agent can't take a move right now (null = fine). `request` adds the trade window, cooldown and one-at-a-time rules. */
export function agentBlocked(l: League, opts: { request?: boolean } = {}): string | null {
  const c = l.career
  if (!c || c.status !== 'active') return 'Your career isn’t active.'
  const p = followed(l)
  if (!p.teamId) return 'You need a team first.'
  if (c.offers) return 'Pick a contract first.'
  if (c.alert) return 'Deal with the news first.'
  if (c.retirement) return 'Answer the retirement prompt first.'
  if (c.agent?.tradeOffers?.length) return 'You have trade offers waiting.'
  if (opts.request) {
    if (!tradesOpen(l)) return 'The trade window is closed.'
    if (c.agent?.request) return 'You already have a request open.'
    if (c.agent?.cooldownUntil !== undefined && l.day < c.agent.cooldownUntil) return `Your agent needs a break — try again in ${c.agent.cooldownUntil - l.day} days.`
  }
  return null
}

const nudgeTrust = (l: League, by: number): void => {
  const t = ensureTrust(l)
  if (t) t.score = clamp(t.score + by, 0, 100)
}
const bumpBuzz = (l: League, id: string, by: number): void => { l.fans.players[id] = clamp(buzzOf(l, id) + by, -100, 100) }

/** He pledges to stay with his team: they will always make a re-sign offer. */
export function declareLoyal(l: League): string | null {
  const why = agentBlocked(l)
  if (why) return why
  const a = agentOf(l)
  if (a.loyal) return `You’re already loyal to your team.`
  a.loyal = { teamId: followed(l).teamId!, since: l.day }
  bumpBuzz(l, followed(l).id, 3)
  return null
}

/** Takes the pledge back: a little trust and fan goodwill lost. */
export function retractLoyalty(l: League): void {
  const a = agentOf(l)
  if (!a.loyal) return
  a.loyal = null
  nudgeTrust(l, -AGENT.retractTrust)
  bumpBuzz(l, followed(l).id, -AGENT.retractFans)
}

const NEED: Record<Suitor['reason'], number> = { needsRole: 1, buildAround: 0.7, contenderPiece: 0.6, vetForKids: 0.5 }
const PREFERRED_BUMP = 0.15

/** Up to 6 teams that might want him, best first: need, what he is worth to them, cap room, and a nudge for preferred teams. */
export function refreshScouting(l: League): void {
  const p = followed(l)
  const a = agentOf(l)
  const pref = new Set(a.preferred ?? [])
  const ask = askSalary(l, p)
  const worth = (mode: 'contend' | 'rebuild') => playerValue(l, p, mode)
  const top = Math.max(worth('contend'), worth('rebuild'), 1e-9)
  const out: Suitor[] = []
  for (const teamId of Object.keys(l.teams)) {
    if (teamId === p.teamId) continue
    const why = suitorReason(l, teamId, p)
    if (!why) continue
    const label = teamLabel(l, teamId)
    const capRoom = !capProblem(l, teamId, { addSalary: ask, addCount: 1 })
    const mode = label === 'contender' ? 'contend' : 'rebuild'
    const interest = NEED[why.id] + 0.5 * (worth(mode) / top) + (capRoom ? 0.2 : 0) + (pref.has(teamId) ? PREFERRED_BUMP : 0)
    out.push({ teamId, label, reason: why.id, reasonText: why.text, interest: Math.round(interest * 1000) / 1000, role: projectRole(l, p, teamId), capRoom })
  }
  a.scouting = out.sort((x, y) => y.interest - x.interest || (x.teamId < y.teamId ? -1 : 1)).slice(0, 6)
  a.scoutedAt = l.day
}

/** Up to three teams he'd rather go to: a nudge for scouting and offers, never a guarantee. */
export function setPreferred(l: League, teamIds: string[]): void {
  const mine = followed(l).teamId
  agentOf(l).preferred = [...new Set(teamIds)].filter((id) => l.teams[id] && id !== mine).slice(0, 3)
}

/** What the Agent screen shows first: where his team stands and how much leverage he has. */
export function agentSituation(l: League): { record: string; morale: number; role: RoleId; label: TeamLabel; leverage: 'high' | 'medium' | 'low' } {
  const p = followed(l)
  const row = p.teamId ? standingsOf(l).find((r) => r.teamId === p.teamId) : undefined
  const role = l.career?.trust?.role ?? 'rotation'
  return {
    record: `${row?.w ?? 0}-${row?.l ?? 0}`, morale: p.morale, role, label: p.teamId ? teamLabel(l, p.teamId) : 'competitive',
    leverage: isStar(l, p) ? 'high' : role === 'starter' || role === 'sixthMan' ? 'medium' : 'low',
  }
}

/**
 * The weekly Agent step (same day as the sudden-move roll). Returns true when it changed his team or created offers,
 * so the caller skips the sudden roll that week.
 */
export function weeklyAgent(l: League, _rng: Rng): boolean {
  refreshScouting(l)
  return false
}
