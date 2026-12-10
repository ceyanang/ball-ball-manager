import { MAX_SALARY, MIN_SALARY, ROSTER_MAX } from '../constants'
import { rostersChanged } from './careerOvr'
import { capProblem, capSeason, committed, log, ovr, pname, refreshRotation, teamPlayers, tname, tradesOpen } from '../gm/cap'
import { askSalary, askYears, strengthOrder, teamMode } from '../gm/value'
import { AI_AI_FLOOR, AI_AI_MARGIN, type Asset, assetLabel, assetsValue, executeTrade, packageValue, suggestPackage, tradeableAssets, tradeProblem } from '../gm/trade'
import { ping } from '../stories/inbox'
import { clamp, storyRng } from '../stories/state'
import type { Rng } from '../rng'
import type { League, Player } from '../types'
import type { CareerOffer } from './types'
import { impactScore } from './impact'
import { suitorReason, teamLabel } from './agentTeams'
import { AGENT, leftTeam, stardomOf } from './agent'

export type { CareerOffer }

const followed = (l: League): Player => l.players[l.career!.playerId]
const room = (l: League, teamId: string) => teamPlayers(l, teamId).length < ROSTER_MAX

/** How many teammates are better than he is, as a role word for the offer note. */
function roleNote(l: League, teamId: string, p: Player): string {
  const better = committed(l, teamId).filter((q) => q.id !== p.id && ovr(q) > ovr(p)).length
  return better < 5 ? 'starter minutes' : better < 9 ? 'rotation minutes' : 'bench role'
}

/**
 * What he can sign right now: his own team's re-sign offer, a few CPU offers from teams with room under the cap, and
 * always a minimum deal so a career can never dead-end. Deterministic for the save.
 */
export function contractOffers(l: League): CareerOffer[] {
  const p = followed(l)
  const rng = storyRng(l, 913)
  const ask = askSalary(l, p)
  const years = askYears(p)
  const order = strengthOrder(l)
  const current = p.teamId
  const scored: { o: CareerOffer; v: number }[] = []
  const loyalTeam = l.career?.status === 'active' && current && l.career.agent?.loyal?.teamId === current ? current : null
  for (const teamId of Object.keys(l.teams)) {
    const quality = 1 - order.indexOf(teamId) / Math.max(1, order.length - 1)
    const mine = teamId === current
    const roll = rng.next()
    const loyalHere = teamId === loyalTeam
    const salary = loyalHere
      ? clamp(Math.round((ask * (1 + AGENT.loyalPay * stardomOf(l, p))) / 100) * 100, MIN_SALARY, MAX_SALARY)
      : clamp(Math.round((ask * (0.88 + 0.22 * roll + (mine ? 0.04 : 0))) / 100) * 100, MIN_SALARY, MAX_SALARY)
    const yrs = clamp(years + rng.int(-1, 1), 1, 5)
    if (!loyalHere && capProblem(l, teamId, { addSalary: salary, addCount: mine ? 0 : 1 })) continue
    const role = roleNote(l, teamId, p)
    const why = suitorReason(l, teamId, p)
    scored.push({
      o: { teamId, salary, years: yrs, note: `${mine ? 'Re-sign' : 'Offer'} · ${role}`, label: teamLabel(l, teamId), ...(why ? { reason: why.id, reasonText: why.text } : {}) },
      v: salary * (1 + 0.15 * quality + (role === 'starter minutes' ? 0.1 : 0) + (why ? 0.12 : mine ? 0 : -0.1) + (l.career?.agent?.preferred?.includes(teamId) ? 0.05 : 0)) + (mine ? 250 : 0),
    })
  }
  const ranked = scored.sort((a, b) => b.v - a.v)
  // A loyal player keeps his team's offer first and gives up leverage: at most one other suitor calls.
  const best = (loyalTeam
    ? [...ranked.filter((x) => x.o.teamId === loyalTeam), ...ranked.filter((x) => x.o.teamId !== loyalTeam).slice(0, 1)]
    : ranked.slice(0, 3)).map((x) => x.o)
  // The floor: a minimum deal from whichever team is shortest of players (cap exception; a spot is cleared on signing).
  const shortest = Object.keys(l.teams).sort((a, b) => teamPlayers(l, a).length - teamPlayers(l, b).length || (a < b ? -1 : 1))[0]
  const minTeam = current && room(l, current) ? current : shortest
  return [...best, { teamId: minTeam, salary: MIN_SALARY, years: 1, note: 'Minimum deal · prove yourself', label: teamLabel(l, minTeam) }]
}

/** Signs him with the chosen team: the league follows him (`userTeamId`), and a full roster loses its weakest man. */
export function acceptOffer(l: League, offer: CareerOffer): void {
  const c = l.career
  if (!c) return
  const p = followed(l)
  const old = p.teamId
  const roster = teamPlayers(l, offer.teamId).filter((q) => q.id !== p.id)
  if (roster.length >= ROSTER_MAX) {
    const worst = [...roster].sort((a, b) => ovr(a) - ovr(b))[0]
    worst.teamId = null
    rostersChanged()
    worst.contract = null
    log(l, 'release', [offer.teamId], [worst.id], `${tname(l, offer.teamId)} cleared a roster spot for ${pname(p)} by releasing ${pname(worst)}.`)
  }
  if (old !== offer.teamId) leftTeam(l)
  p.teamId = offer.teamId
  rostersChanged()
  p.contract = { salary: offer.salary, expires: capSeason(l) + offer.years - 1 }
  l.userTeamId = offer.teamId
  l.teams[offer.teamId].rotation.auto = true
  refreshRotation(l, offer.teamId)
  if (old && old !== offer.teamId) refreshRotation(l, old)
  log(l, 'sign', [offer.teamId], [p.id], `${tname(l, offer.teamId)} signed ${pname(p)}: ${offer.years} yr${offer.years > 1 ? 's' : ''}.`)
  c.log.push({ season: l.season, text: `Signed with ${tname(l, offer.teamId)} (${offer.years} yr).` })
  c.offers = null
}

/** Tunables for the weekly trade-or-cut roll. */
export const MOVE = {
  /** Games (this season and last) before his production counts toward where he stands on the team. */
  minGames: 6,
  /** A first-round pick's rookie deal is guaranteed: no cut for this many seasons after his draft. */
  guaranteedSeasons: 2,
  /** Under this age teams would rather stash or move a prospect than waive him: cut odds scale by `youngCut`. */
  youngAge: 24, youngCut: 0.2,
  /** A second-round pick in his first season is cheap to keep: cut odds scale by this. */
  secondRoundRookieCut: 0.4,
}

/** Where he ranks on his team (0 = best) by average impact per game, this season and last; null until he has `MOVE.minGames`. */
export function productionRank(l: League, p: Player): number | null {
  if (!p.teamId) return null
  const roster = new Set(teamPlayers(l, p.teamId).map((q) => q.id))
  const sum = new Map<string, { gp: number; score: number }>()
  for (const s of Object.values(l.statLines)) {
    if (!roster.has(s.playerId) || s.season < l.season - 1 || s.gp <= 0) continue
    const a = sum.get(s.playerId) ?? { gp: 0, score: 0 }
    a.gp += s.gp
    a.score += impactScore(s, s.gp)
    sum.set(s.playerId, a)
  }
  const mine = sum.get(p.id)
  if (!mine || mine.gp < MOVE.minGames) return null
  const per = mine.score / mine.gp
  return [...sum.entries()].filter(([id, a]) => id !== p.id && a.gp >= MOVE.minGames && a.score / a.gp > per).length
}

/**
 * Weekly odds that the league moves him: bad play, an overpaid deal, a crowded roster and low morale all raise them.
 * "Bad" is judged on the better of his OVR rank and his production rank, so a low-rated kid who is putting up numbers
 * counts as the contributor he is. Cuts are rare for a guaranteed first-round rookie (never) and for young prospects.
 */
export function suddenMoveChance(l: League): { trade: number; cut: number } {
  const p = followed(l)
  if (!p.teamId) return { trade: 0, cut: 0 }
  const roster = teamPlayers(l, p.teamId).sort((a, b) => ovr(b) - ovr(a))
  const prod = productionRank(l, p)
  const rank = Math.min(roster.findIndex((q) => q.id === p.id), prod ?? Infinity)
  const bad = clamp((rank - 4) / 8, 0, 1)
  const morale = clamp((50 - p.morale) / 50, 0, 1)
  const pay = p.contract ? clamp(p.contract.salary / Math.max(MIN_SALARY, askSalary(l, p)) - 1, 0, 1) : 0
  const crowded = clamp((roster.length - 13) / 2, 0, 1)
  // A core piece (top-4 on his team, fading out by 8th) is rarely shopped: teams build around their starters.
  const core = clamp((7 - rank) / 4, 0, 1)
  const d = p.draft
  const since = d ? l.season - d.season : Infinity
  const protect = d?.round === 1 && since < MOVE.guaranteedSeasons ? 0
    : (p.age < MOVE.youngAge ? MOVE.youngCut : 1) * (d?.round === 2 && since < 1 ? MOVE.secondRoundRookieCut : 1)
  const protectedStar = l.career?.agent?.loyal?.teamId === p.teamId && rank < AGENT.loyalRank
  return {
    trade: (0.012 + 0.05 * bad + 0.02 * morale + 0.015 * pay + 0.01 * crowded) * (1 - 0.8 * core) * (protectedStar ? AGENT.loyalTrade : 1) * (l.career?.agent?.availableSince !== undefined ? AGENT.availableOdds : 1),
    cut: protectedStar ? 0 : (0.001 + 0.03 * bad * bad + 0.01 * morale * bad) * protect,
  }
}

/** What each team that could take him would send back. */
export interface HisTrade { to: string; back: Asset[] }

/**
 * Real offers for him: CPU teams that can put together a package his current team accepts on value (the same bar a GM
 * trade has to clear), cheapest first, and that the buyer itself still comes out ahead on. Tries teams in a random order
 * (`only` teams first); at most `max`. With `relaxed` (a star demanding out) and no strict deal, his team's bar drops in
 * steps (70% / 50% / 30% / anything legal) until at least one package exists.
 */
export function fairTrades(l: League, from: string, p: Player, rng: Rng, max: number, opts: { only?: string[]; relaxed?: boolean; floors?: number[] } = {}): HisTrade[] {
  const wanted: Asset[] = [{ kind: 'player', id: p.id }]
  const shuffled = rng.shuffle(Object.keys(l.teams).filter((id) => id !== from))
  const first = (opts.only ?? []).filter((id) => id !== from && l.teams[id])
  const teams = opts.only ? [...first, ...shuffled.filter((id) => !first.includes(id))] : shuffled.slice(0, 10)
  const out: HisTrade[] = []
  for (const to of teams) {
    if (out.length >= max) break
    const back = suggestPackage(l, to, from, wanted)
    if (!back?.length) continue
    // The buyer has to want it too, by the same bar CPU-to-CPU trades use.
    const mode = teamMode(l, to)
    if (packageValue(l, to, wanted, back, mode) >= assetsValue(l, back, mode) * AI_AI_MARGIN + AI_AI_FLOOR) out.push({ to, back })
  }
  if (out.length || !opts.relaxed) return out
  // Relaxed searches every team (a hard cap can rule out most of them), `only` teams first.
  const everyone = [...first, ...shuffled.filter((id) => !first.includes(id))]
  // Relaxed: every legal package the buyer would still accept (it must not lose more than 15%), scored by what his team gets.
  const sMode = teamMode(l, from)
  const worth = assetsValue(l, wanted, sMode)
  const legal = new Map<string, { back: Asset[]; sv: number }[]>()
  const candidates = (buyer: string) => {
    if (legal.has(buyer)) return legal.get(buyer)!
    const bMode = teamMode(l, buyer)
    const pool = tradeableAssets(l, buyer)
      .map((a) => ({ a, v: packageValue(l, from, [a], wanted, sMode) }))
      .filter((x) => x.v > 0)
      .sort((x, y) => y.v - x.v)
      .slice(0, 10)
    const combos: Asset[][] = [[]]
    for (let i = 0; i < pool.length; i++) {
      combos.push([pool[i].a])
      for (let j = i + 1; j < pool.length; j++) combos.push([pool[i].a, pool[j].a])
    }
    const ok = combos.filter((give) => packageValue(l, buyer, wanted, give, bMode) >= 0.85 * assetsValue(l, give, bMode) && !tradeProblem(l, { a: buyer, b: from, aGives: give, bGives: wanted }))
      .map((give) => ({ back: give, sv: give.length ? packageValue(l, from, give, wanted, sMode) : 0 }))
    legal.set(buyer, ok)
    return ok
  }
  for (const floor of opts.floors ?? [0.7, 0.5, 0.3, 0]) {
    for (const to of everyone) {
      if (out.length >= max) break
      const best = candidates(to).filter((c) => c.sv >= floor * worth).sort((x, y) => y.sv - x.sv)[0]
      if (best) out.push({ to, back: best.back })
    }
    if (out.length) break
  }
  return out
}

/** The first real offer for him (strict value bar), or null. */
const fairTrade = (l: League, from: string, p: Player, rng: Rng): HisTrade | null => fairTrades(l, from, p, rng, 1)[0] ?? null

/**
 * Moves him from `from` to `to` for `back` (the same bookkeeping whoever started it): the league follows him, the new
 * team plays its auto rotation, and he gets the log line, inbox note and pop-up. `lead` replaces the alert's first line.
 */
export function moveHim(l: League, from: string, to: string, back: Asset[], lead?: string): void {
  const c = l.career!
  const p = followed(l)
  const got = back.length ? back.map((a) => assetLabel(l, a)).join(', ') : 'nothing'
  executeTrade(l, { a: from, b: to, aGives: [{ kind: 'player', id: p.id }], bGives: back })
  leftTeam(l)
  l.userTeamId = to
  l.teams[to].rotation.auto = true
  refreshRotation(l, to)
  c.log.push({ season: l.season, text: `Traded to ${tname(l, to)} for ${got}.` })
  ping(l, 'morale', `career-trade-${l.season}-${l.day}`, `You were traded to ${tname(l, to)}`, `${tname(l, from)} sent you to ${tname(l, to)} for ${got}. New city, new role.`)
  c.alert = { kind: 'trade', title: `Traded to ${tname(l, to)}!`, lines: [lead ?? `${tname(l, from)} sent you to ${tname(l, to)}.`, `Coming back: ${got}.`], fromTeamId: from, toTeamId: to, season: l.season, day: l.day }
}

/**
 * Rolls the weekly sudden move. A trade moves him to another CPU team only when one offers a package his current team
 * values above him (no fair offer, no trade). A rolled cut is tried as a trade first; only when nobody bids (or the
 * deadline has passed) is he waived, unsigned with a pending contract choice. Returns what happened.
 */
export function rollSuddenMove(l: League, rng: Rng): 'trade' | 'cut' | null {
  const c = l.career
  const p = followed(l)
  if (!c || c.status !== 'active' || !p.teamId || c.offers || l.phase !== 'regular') return null
  const chance = suddenMoveChance(l)
  const r = rng.next()
  const from = p.teamId
  // A team ready to let him go shops him first: a cut only happens when nobody will give anything for him.
  const deal = r < chance.cut + chance.trade && tradesOpen(l) ? fairTrade(l, from, p, rng) : null
  if (r < chance.cut && !deal) {
    leftTeam(l)
    p.teamId = null
    rostersChanged()
    p.contract = null
    refreshRotation(l, from)
    log(l, 'release', [from], [p.id], `${tname(l, from)} waived ${pname(p)}.`)
    c.log.push({ season: l.season, text: `Cut by ${tname(l, from)}.` })
    c.offers = contractOffers(l)
    c.alert = { kind: 'cut', title: `Cut by ${tname(l, from)}`, lines: ['Your agent has a few teams on the line.'], fromTeamId: from, toTeamId: null, season: l.season, day: l.day }
    ping(l, 'morale', `career-cut-${l.season}-${l.day}`, `You were cut by ${tname(l, from)}`, 'Your agent has a few teams on the line. Pick one — or take the minimum and prove yourself.')
    return 'cut'
  }
  if (deal) {
    moveHim(l, from, deal.to, deal.back)
    return 'trade'
  }
  return null
}
