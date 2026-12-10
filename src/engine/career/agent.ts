import { capProblem, teamPlayers, tradesOpen } from '../gm/cap'
import { askSalary, playerValue, standingsOf } from '../gm/value'
import type { Rng } from '../rng'
import { assetLabel, tradeProblem } from '../gm/trade'
import { fairTrades, moveHim, productionRank, type HisTrade } from './contracts'
import { executeTrade } from '../gm/trade'
import { ovr } from '../gm/cap'
import { pname, tname } from '../gm/cap'
import { ping } from '../stories/inbox'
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
    if (l.phase !== 'regular' || !tradesOpen(l)) return 'The trade window is closed.'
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

/** He is no longer where the agent state was about: loyalty, requests, availability and waiting offers all lapse (cooldown and scouting stay). */
export function leftTeam(l: League): void {
  const a = l.career?.agent
  if (!a) return
  a.loyal = null
  a.request = null
  delete a.availableSince
  a.tradeOffers = null
  a.tradeOffersFor = null
}

/** Says he is open to moving: the weekly trade chance goes up and a fair offer may arrive. */
export function setAvailable(l: League, on: boolean): string | null {
  const why = agentBlocked(l)
  if (why) return why
  const a = agentOf(l)
  if (on) a.availableSince = l.day
  else delete a.availableSince
  return null
}

/** A formal demand to be traded, optionally naming up to three teams; resolved at the next weekly step. */
export function requestTrade(l: League, shortlist?: string[]): string | null {
  const why = agentBlocked(l, { request: true })
  if (why) return why
  const mine = followed(l).teamId
  agentOf(l).request = { kind: 'self', since: l.day, shortlist: [...new Set(shortlist ?? [])].filter((id) => l.teams[id] && id !== mine).slice(0, 3) }
  return null
}

/** 0..1: how likely his own request is granted (stars always get it). Low morale, low trust, a losing team and a crowded roster raise it. */
export function requestOdds(l: League, p: Player): number {
  if (isStar(l, p)) return 1
  const lowMorale = clamp((55 - p.morale) / 55, 0, 1)
  const lowTrust = 1 - clamp((l.career?.trust?.score ?? 40) / 100, 0, 1)
  const label = p.teamId ? teamLabel(l, p.teamId) : 'competitive'
  const losing = label === 'rebuilding' ? 1 : label === 'competitive' ? 0.4 : 0
  const crowded = p.teamId ? clamp((teamPlayers(l, p.teamId).length - 13) / 2, 0, 1) : 0
  return clamp(0.1 + 0.35 * lowMorale + 0.25 * lowTrust + 0.2 * losing + 0.1 * crowded, 0.05, 0.9)
}

const offerText = (l: League, o: HisTrade): string => `${tname(l, o.to)} would send ${o.back.length ? o.back.map((a) => assetLabel(l, a)).join(', ') : 'nothing'}.`
const toOffers = (l: League, ts: HisTrade[]) => ts.map((o) => ({ toTeamId: o.to, back: o.back, text: offerText(l, o) }))
/** Offers made today are picked tomorrow at the earliest, so they need the window open then too. */
const windowOpenNext = (l: League): boolean => l.phase === 'regular' && l.day + 1 <= l.tradeDeadlineDay

/** The window closed before the front office could act: the request ends with a note, not a penalty. */
function lapse(l: League): 'denied' {
  l.career!.log.push({ season: l.season, text: 'The trade window closed before your request could be answered.' })
  ping(l, 'tradeRequest', `agent-lapse-${l.season}-${l.day}`, 'Trade request lapsed', 'The trade window closed before the front office could act. Nothing was lost.')
  return 'denied'
}
const setCooldown = (l: League, days: number): void => { agentOf(l).cooldownUntil = l.day + days }

/** The weekly resolution of his own open request: a star is moved, anyone else rolls `requestOdds`. */
function resolveOwnRequest(l: League, rng: Rng, find: typeof fairTrades): 'offers' | 'denied' | null {
  const a = agentOf(l)
  const req = a.request!
  const p = followed(l)
  a.request = null
  if (!p.teamId) return null
  if (!windowOpenNext(l)) return lapse(l)
  const star = isStar(l, p)
  if (star || rng.next() < requestOdds(l, p)) {
    const found = find(l, p.teamId, p, rng, AGENT.offersMax, { only: req.shortlist, relaxed: star })
    // A star must be moved: when nothing fits yet the request stays open (no cost) and is tried again next week.
    if (!found.length && star) { a.request = req; return null }
    if (found.length) {
      a.tradeOffers = toOffers(l, found)
      a.tradeOffersFor = { kind: 'self', targetId: p.id }
      setCooldown(l, AGENT.cooldown)
      if (star) { nudgeTrust(l, -AGENT.starCost.trust); bumpBuzz(l, p.id, -AGENT.starCost.fans); p.morale = Math.max(p.morale, 60) }
      else nudgeTrust(l, -AGENT.plainCost.trust)
      ping(l, 'tradeRequest', `agent-offers-${l.season}-${l.day}`, 'Your agent has trade offers', 'The front office will move you. Pick where you want to go.')
      return 'offers'
    }
  }
  p.morale = clamp(p.morale + AGENT.deniedMorale, 0, 100)
  setCooldown(l, AGENT.deniedCooldown)
  l.career!.log.push({ season: l.season, text: 'Asked for a trade; the front office said no.' })
  ping(l, 'tradeRequest', `agent-denied-${l.season}-${l.day}`, 'Trade request denied', `${tname(l, p.teamId)} aren’t moving you right now.`)
  return 'denied'
}

/** 0..1: how likely the front office moves a teammate because he asked. His trust, stardom and importance help; a core target hurts. */
export function teammateOdds(l: League, targetId: string): number {
  const p = followed(l)
  const roster = teamPlayers(l, p.teamId!).sort((a, b) => ovr(b) - ovr(a))
  const prod = productionRank(l, p)
  const rank = Math.min(roster.findIndex((q) => q.id === p.id), prod ?? Infinity)
  const importance = clamp((8 - rank) / 8, 0, 1)
  const targetRank = roster.findIndex((q) => q.id === targetId)
  const core = targetRank < 0 ? 0 : clamp((6 - targetRank) / 6, 0, 1)
  const trust = clamp((l.career?.trust?.score ?? 40) / 100, 0, 1)
  return clamp(0.05 + 0.4 * trust + 0.3 * stardomOf(l, p) + 0.25 * importance - 0.35 * core, 0.02, 0.9)
}

/** Asks the front office to move a teammate; resolved at the next weekly step. */
export function requestTeammateTrade(l: League, targetId: string): string | null {
  const why = agentBlocked(l, { request: true })
  if (why) return why
  const p = followed(l)
  if (targetId === p.id) return 'Ask for a trade for yourself instead.'
  const t = l.players[targetId]
  if (!t || t.teamId !== p.teamId) return 'He isn’t your teammate.'
  agentOf(l).request = { kind: 'teammate', targetId, since: l.day }
  return null
}

function resolveTeammateRequest(l: League, rng: Rng, find: typeof fairTrades): 'denied' | 'done' | null {
  const a = agentOf(l)
  const req = a.request!
  const p = followed(l)
  a.request = null
  const t = req.targetId ? l.players[req.targetId] : undefined
  const from = p.teamId
  if (!from) return null
  if (!tradesOpen(l)) return lapse(l)
  if (t && t.teamId === from && rng.next() < teammateOdds(l, t.id)) {
    const deal = find(l, from, t, rng, 1, { relaxed: true, floors: [0.7, 0.5] })[0]
    if (deal) {
      const got = deal.back.length ? deal.back.map((x) => assetLabel(l, x)).join(', ') : 'nothing'
      executeTrade(l, { a: from, b: deal.to, aGives: [{ kind: 'player', id: t.id }], bGives: deal.back })
      setCooldown(l, AGENT.cooldown)
      nudgeTrust(l, -AGENT.plainCost.trust)
      l.career!.log.push({ season: l.season, text: `The front office traded ${pname(t)} to ${tname(l, deal.to)}.` })
      ping(l, 'tradeRequest', `agent-mate-${l.season}-${l.day}`, `${pname(t)} was traded`, `${tname(l, from)} sent ${pname(t)} to ${tname(l, deal.to)} for ${got}.`)
      return 'done'
    }
  }
  nudgeTrust(l, -2)
  p.morale = clamp(p.morale - 2, 0, 100)
  setCooldown(l, AGENT.deniedCooldown)
  l.career!.log.push({ season: l.season, text: 'Asked the front office to move a teammate; they said no.' })
  ping(l, 'tradeRequest', `agent-mate-no-${l.season}-${l.day}`, 'Teammate trade request denied', 'The front office isn’t selling.')
  return 'denied'
}

/**
 * The weekly Agent step (same day as the sudden-move roll): refreshes the scouting report, resolves his open request,
 * and lets an "available" player hear a fair offer. `'offers'` means a choice is waiting; `'denied'` that a request
 * was settled and `'done'` that a teammate was moved (the caller skips the sudden roll for all three; only `'offers'` pauses).
 */
export function weeklyAgent(l: League, rng: Rng, find: typeof fairTrades = fairTrades): 'offers' | 'denied' | 'done' | null {
  refreshScouting(l)
  const a = agentOf(l)
  if (a.tradeOffers?.length) return null
  if (a.request) return a.request.kind === 'teammate' ? resolveTeammateRequest(l, rng, find) : resolveOwnRequest(l, rng, find)
  const p = followed(l)
  if (a.availableSince !== undefined && p.teamId && windowOpenNext(l) && rng.next() < 0.4) {
    const found = find(l, p.teamId, p, rng, AGENT.offersMax)
    if (found.length) {
      a.tradeOffers = toOffers(l, found)
      a.tradeOffersFor = { kind: 'self', targetId: p.id }
      ping(l, 'tradeRequest', `agent-offers-${l.season}-${l.day}`, 'Teams are calling', 'Your agent has trade offers on the table.')
      return 'offers'
    }
  }
  return null
}

/** He takes one of the waiting offers: the same move a sudden trade makes, with the agent's name on it. */
export function pickTradeOffer(l: League, index: number): string | null {
  const a = agentOf(l)
  const o = a.tradeOffers?.[index]
  const p = followed(l)
  if (!o || !p.teamId) return 'That offer is gone.'
  const bad = tradeProblem(l, { a: o.toTeamId, b: p.teamId, aGives: o.back, bGives: [{ kind: 'player', id: p.id }] })
  if (bad) { a.tradeOffers = a.tradeOffers!.filter((_, i) => i !== index); if (!a.tradeOffers.length) a.tradeOffers = null; return bad }
  const from = p.teamId
  moveHim(l, from, o.toTeamId, o.back, 'Your agent got you where you wanted to go.')
  return null
}

/** He turns them all down; the cooldown stays. */
export function declineTradeOffers(l: League): void {
  const a = agentOf(l)
  a.tradeOffers = null
  a.tradeOffersFor = null
}
