import { tradesOpen } from '../gm/cap'
import { clamp } from '../stories/state'
import { buzzOf, fanOf } from '../stories/sentiment'
import { ensureTrust } from './trust'
import type { League, Player } from '../types'
import type { AgentState } from './types'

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
