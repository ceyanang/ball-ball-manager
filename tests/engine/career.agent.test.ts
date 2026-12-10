import { describe, expect, it } from 'vitest'
import { teamLabel } from '../../src/engine/career/agentTeams'
import { contractOffers } from '../../src/engine/career/contracts'
import { MIN_SALARY } from '../../src/engine/constants'
import { active, me } from './agentFixtures'

describe('contract offers carry labels and reasons', () => {
  it('every offer has the team label', () => {
    const l = active()
    for (const o of contractOffers(l)) expect(o.label).toBe(teamLabel(l, o.teamId))
  })
  it('non-minimum offers with a reason come before those without', () => {
    const l = active()
    const offers = contractOffers(l).filter((o) => o.note !== 'Minimum deal · prove yourself')
    expect(offers.length).toBeGreaterThan(0)
    const firstNo = offers.findIndex((o) => !o.reason)
    if (firstNo >= 0) expect(offers.slice(firstNo).every((o) => !o.reason || o.teamId === me(l).teamId)).toBe(true)
    expect(offers.some((o) => o.reason && o.reasonText)).toBe(true)
  })
  it('the minimum deal is always present', () => {
    const o = contractOffers(active()).at(-1)!
    expect(o.salary).toBe(MIN_SALARY)
  })
})

// ---- Task 3: loyalty ----
import { acceptOffer, rollSuddenMove, suddenMoveChance } from '../../src/engine/career/contracts'
import { agentOf, declareLoyal, retractLoyalty, stardomOf } from '../../src/engine/career/agent'
import { ensureTrust } from '../../src/engine/career/trust'
import { teamPlayers } from '../../src/engine/gm/cap'
import { askSalary } from '../../src/engine/gm/value'
import { MAX_SALARY } from '../../src/engine/constants'
import type { League } from '../../src/engine/types'
import type { Rng } from '../../src/engine/rng'

const vet = (l: League) => { me(l).age = 27; me(l).draft = { ...me(l).draft!, season: l.season - 6, round: 2 } }
const weakTeammates = (l: League) => {
  for (const q of teamPlayers(l, me(l).teamId!)) if (q.id !== me(l).id) q.ratings = Object.fromEntries(Object.keys(q.ratings).map((k) => [k, 40])) as unknown as typeof q.ratings
}
const strongTeammates = (l: League) => {
  for (const q of teamPlayers(l, me(l).teamId!)) if (q.id !== me(l).id) q.ratings = Object.fromEntries(Object.keys(q.ratings).map((k) => [k, 99])) as unknown as typeof q.ratings
}
const expiring = (l: League) => { me(l).contract!.expires = l.season }

describe('loyalty', () => {
  it('declareLoyal sets loyal to his team', () => {
    const l = active()
    expect(declareLoyal(l)).toBeNull()
    expect(agentOf(l).loyal?.teamId).toBe(me(l).teamId)
  })
  it('declareLoyal refuses when already loyal, without a team, or with offers pending', () => {
    const l = active()
    declareLoyal(l)
    expect(declareLoyal(l)).toMatch(/\S/)
    const l2 = active()
    l2.career!.offers = contractOffers(l2)
    expect(declareLoyal(l2)).toMatch(/\S/)
    const l3 = active()
    me(l3).teamId = null
    expect(declareLoyal(l3)).toMatch(/\S/)
  })
  it('a loyal player always gets his team re-sign offer, even over the cap', () => {
    const l = active()
    expiring(l)
    for (const q of teamPlayers(l, me(l).teamId!)) if (q.id !== me(l).id && q.contract) q.contract.salary = MAX_SALARY
    declareLoyal(l)
    const o = contractOffers(l)[0]
    expect(o.teamId).toBe(me(l).teamId)
    expect(o.note.startsWith('Re-sign')).toBe(true)
  })
  it('the loyal offer pays more for a star', () => {
    const l = active()
    expiring(l)
    declareLoyal(l)
    const p = me(l)
    const plain = contractOffers(l)[0].salary
    expect(Math.abs(plain - Math.round((askSalary(l, p) * (1 + 0.08 * stardomOf(l, p))) / 100) * 100)).toBeLessThanOrEqual(100)
    ensureTrust(l)!.role = 'star'
    expect(stardomOf(l, p)).toBe(1)
    const star = contractOffers(l)[0].salary
    expect(star).toBeGreaterThanOrEqual(Math.min(MAX_SALARY, Math.round((askSalary(l, p) * 1.08) / 100) * 100) - 100)
    expect(star).toBeGreaterThanOrEqual(plain)
  })
  it('loyal leaves at most one other non-minimum offer', () => {
    const l = active()
    expiring(l)
    declareLoyal(l)
    const others = contractOffers(l).filter((o) => o.teamId !== me(l).teamId && o.note !== 'Minimum deal · prove yourself')
    expect(others.length).toBeLessThanOrEqual(1)
  })
  it('loyalty cuts a top-6 player trade chance to a quarter and removes the cut', () => {
    const l = active()
    vet(l)
    weakTeammates(l)
    const before = suddenMoveChance(l)
    expect(before.cut).toBeGreaterThan(0)
    declareLoyal(l)
    const after = suddenMoveChance(l)
    expect(after.trade).toBeLessThanOrEqual(before.trade * 0.25 + 1e-9)
    expect(after.cut).toBe(0)
  })
  it('moving to another team clears loyalty (accepted offer and a forced sudden move)', () => {
    const l = active()
    declareLoyal(l)
    const other = Object.keys(l.teams).find((id) => id !== me(l).teamId)!
    acceptOffer(l, { teamId: other, salary: 2000, years: 2, note: 'x' })
    expect(agentOf(l).loyal).toBeNull()
    const l2 = active()
    vet(l2)
    strongTeammates(l2)
    declareLoyal(l2)
    const rng = { next: () => 0, shuffle: <T,>(a: T[]) => a, int: (a: number) => a } as unknown as Rng
    expect(rollSuddenMove(l2, rng)).not.toBeNull()
    expect(agentOf(l2).loyal).toBeNull()
  })
  it('retractLoyalty clears loyal and lowers trust', () => {
    const l = active()
    declareLoyal(l)
    const t0 = ensureTrust(l)!.score
    retractLoyalty(l)
    expect(agentOf(l).loyal).toBeNull()
    expect(ensureTrust(l)!.score).toBe(t0 - 3)
  })
})

// ---- Task 4: scouting and preferred teams ----
import { agentSituation, refreshScouting, setPreferred } from '../../src/engine/career/agent'
import { simDays } from '../../src/engine/season/advance'

describe('scouting', () => {
  it('lists up to 6 suitors with reasons, none from his own team, best first', () => {
    const l = active()
    refreshScouting(l)
    const s = agentOf(l).scouting!
    expect(s.length).toBeGreaterThan(0)
    expect(s.length).toBeLessThanOrEqual(6)
    expect(s.every((x) => x.teamId !== me(l).teamId && x.reasonText.length > 0)).toBe(true)
    expect(s.map((x) => x.interest)).toEqual([...s.map((x) => x.interest)].sort((a, b) => b - a))
    expect(s.every((x) => x.interest > 0)).toBe(true)
  })
  it('is deterministic for the same save', () => {
    const l = active()
    refreshScouting(l)
    const a = JSON.stringify(agentOf(l).scouting)
    refreshScouting(l)
    expect(JSON.stringify(agentOf(l).scouting)).toBe(a)
  })
  it('refreshes weekly in season', () => {
    const l = simDays(active(), 8)
    expect(l.career!.agent?.scoutedAt).toBeGreaterThanOrEqual(1)
    expect(l.career!.agent?.scouting?.length).toBeGreaterThan(0)
  })
  it('a preferred team gets more interest, without removing the others', () => {
    const l = active()
    refreshScouting(l)
    const before = agentOf(l).scouting!
    const t = before.at(-1)!.teamId
    setPreferred(l, [t])
    refreshScouting(l)
    const after = agentOf(l).scouting!
    expect(after.find((x) => x.teamId === t)!.interest).toBeGreaterThan(before.find((x) => x.teamId === t)!.interest)
    expect(after.length).toBe(before.length)
  })
  it('setPreferred keeps at most 3 and drops his own team and unknown ids', () => {
    const l = active()
    const ids = Object.keys(l.teams).filter((id) => id !== me(l).teamId)
    setPreferred(l, [me(l).teamId!, 'nope', ids[0], ids[1], ids[2], ids[3]])
    expect(agentOf(l).preferred).toEqual([ids[0], ids[1], ids[2]])
  })
  it('a preferred team is never pushed down the contract offers', () => {
    const l = active()
    expiring(l)
    const base = contractOffers(l)
    const t = base[Math.min(2, base.length - 2)].teamId
    setPreferred(l, [t])
    const after = contractOffers(l)
    expect(after.findIndex((o) => o.teamId === t)).toBeGreaterThanOrEqual(0)
    expect(after.findIndex((o) => o.teamId === t)).toBeLessThanOrEqual(base.findIndex((o) => o.teamId === t))
  })
  it('agentSituation reads his record, role, label and leverage', () => {
    const l = active()
    const s = agentSituation(l)
    expect(s.record).toMatch(/^\d+-\d+$/)
    expect(['high', 'medium', 'low']).toContain(s.leverage)
    ensureTrust(l)!.role = 'star'
    expect(agentSituation(l).leverage).toBe('high')
  })
})

// ---- Task 5: his own trade request and "available" ----
import { AGENT, declineTradeOffers, pickTradeOffer, requestOdds, requestTrade, setAvailable, weeklyAgent } from '../../src/engine/career/agent'

const fakeRng = (next: number) => ({ next: () => next, shuffle: <T,>(a: T[]) => [...a], int: (a: number) => a }) as unknown as Rng
const makeStar = (l: League) => { const t = ensureTrust(l)!; t.role = 'star'; t.score = 95 }

describe('own trade request', () => {
  it('is refused after the deadline, with offers pending, in cooldown, or without a team', () => {
    const l = active()
    l.day = l.tradeDeadlineDay + 1
    expect(requestTrade(l)).toMatch(/closed/)
    const l2 = active()
    l2.career!.offers = contractOffers(l2)
    expect(requestTrade(l2)).toMatch(/\S/)
    const l3 = active()
    agentOf(l3).cooldownUntil = l3.day + 10
    expect(requestTrade(l3)).toMatch(/break/)
    const l4 = active()
    me(l4).teamId = null
    expect(requestTrade(l4)).toMatch(/\S/)
    const l5 = active()
    expect(requestTrade(l5)).toBeNull()
    expect(requestTrade(l5)).toMatch(/already/)
  })
  it('a star request ends in 1-3 trade offers within one weekly step, and sets the cooldown', () => {
    let l = active()
    makeStar(l)
    expect(requestTrade(l)).toBeNull()
    l.day = 3
    l = simDays(l, 1)
    const a = l.career!.agent!
    expect(a.tradeOffers!.length).toBeGreaterThanOrEqual(1)
    expect(a.tradeOffers!.length).toBeLessThanOrEqual(AGENT.offersMax)
    expect(a.request).toBeNull()
    expect(a.cooldownUntil).toBe(3 + AGENT.cooldown)
  })
  it('a star request still gets an offer when nobody can pay by value', () => {
    const l = active()
    makeStar(l)
    const mine = me(l).teamId!
    for (const q of Object.values(l.players)) if (q.teamId && q.teamId !== mine) q.ratings = Object.fromEntries(Object.keys(q.ratings).map((k) => [k, 40])) as unknown as typeof q.ratings
    for (const pk of l.picks) pk.ownerId = mine
    requestTrade(l)
    expect(weeklyAgent(l, fakeRng(0.5))).toBe('offers')
    expect(agentOf(l).tradeOffers!.length).toBeGreaterThanOrEqual(1)
  })
  it('picking an offer moves him, the league follows, and the offers and loyalty clear', () => {
    const l = active()
    makeStar(l)
    declareLoyal(l)
    requestTrade(l)
    weeklyAgent(l, fakeRng(0.5))
    const to = agentOf(l).tradeOffers![0].toTeamId
    expect(pickTradeOffer(l, 0)).toBeNull()
    expect(me(l).teamId).toBe(to)
    expect(l.userTeamId).toBe(to)
    expect(agentOf(l).tradeOffers).toBeNull()
    expect(agentOf(l).loyal).toBeNull()
  })
  it('declining clears the offers and keeps the cooldown', () => {
    const l = active()
    makeStar(l)
    requestTrade(l)
    weeklyAgent(l, fakeRng(0.5))
    declineTradeOffers(l)
    expect(agentOf(l).tradeOffers).toBeNull()
    expect(agentOf(l).cooldownUntil).toBeGreaterThan(l.day)
  })
  it('request odds rise with low morale and low trust', () => {
    const l = active()
    const p = me(l)
    p.morale = 90
    const calm = requestOdds(l, p)
    p.morale = 10
    expect(requestOdds(l, p)).toBeGreaterThan(calm)
    ensureTrust(l)!.score = 90
    const trusted = requestOdds(l, p)
    ensureTrust(l)!.score = 10
    expect(requestOdds(l, p)).toBeGreaterThan(trusted)
  })
  it('a denied request costs morale and sets the longer cooldown', () => {
    const l = active()
    me(l).morale = 80
    requestTrade(l)
    expect(weeklyAgent(l, fakeRng(0.999))).toBe('denied')
    expect(me(l).morale).toBe(80 + AGENT.deniedMorale)
    expect(agentOf(l).cooldownUntil).toBe(l.day + AGENT.deniedCooldown)
    expect(agentOf(l).request).toBeNull()
  })
  it('a granted non-star request produces offers', () => {
    const l = active()
    requestTrade(l)
    expect(weeklyAgent(l, fakeRng(0))).toBe('offers')
  })
  it('setAvailable raises the weekly trade chance and sets availableSince', () => {
    const l = active()
    vet(l)
    weakTeammates(l)
    const before = suddenMoveChance(l).trade
    expect(setAvailable(l, true)).toBeNull()
    expect(agentOf(l).availableSince).toBe(l.day)
    expect(suddenMoveChance(l).trade).toBeCloseTo(before * AGENT.availableOdds, 9)
  })
  it('the calendar stops while trade offers are waiting', () => {
    const l = active()
    makeStar(l)
    requestTrade(l)
    weeklyAgent(l, fakeRng(0.5))
    const day = l.day
    expect(simDays(l, 3).day).toBe(day)
  })
  it('an open request lapses if he leaves the team another way', () => {
    const l = active()
    requestTrade(l)
    const other = Object.keys(l.teams).find((id) => id !== me(l).teamId)!
    acceptOffer(l, { teamId: other, salary: 2000, years: 2, note: 'x' })
    expect(agentOf(l).request).toBeNull()
  })
})

// ---- Task 6: teammate trade requests ----
import { requestTeammateTrade, teammateOdds } from '../../src/engine/career/agent'
import { ovr } from '../../src/engine/gm/cap'

const mates = (l: League) => teamPlayers(l, me(l).teamId!).filter((q) => q.id !== me(l).id).sort((a, b) => ovr(b) - ovr(a))
const setAll = (q: { ratings: object }, v: number) => { const r = q.ratings as Record<string, number>; for (const k of Object.keys(r)) r[k] = v }

describe('teammate trade requests', () => {
  it('odds rise with his trust', () => {
    const l = active()
    const target = mates(l).at(-1)!
    ensureTrust(l)!.score = 10
    const low = teammateOdds(l, target.id)
    ensureTrust(l)!.score = 90
    expect(teammateOdds(l, target.id)).toBeGreaterThan(low)
  })
  it('odds rise with his stardom', () => {
    const l = active()
    const target = mates(l).at(-1)!
    l.fans.players[me(l).id] = -100
    ensureTrust(l)!.role = 'starter'
    const low = teammateOdds(l, target.id)
    ensureTrust(l)!.role = 'star'
    expect(teammateOdds(l, target.id)).toBeGreaterThan(low)
  })
  it('odds rise with his importance on the team', () => {
    const build = (v: number) => {
      const l = active()
      const target = mates(l).at(-1)!
      setAll(target, 20)
      for (const q of mates(l)) if (q.id !== target.id) setAll(q, v)
      return teammateOdds(l, target.id)
    }
    expect(build(40)).toBeGreaterThan(build(99))
  })
  it('odds fall when the target is a top-3 player', () => {
    const l = active()
    const ms = mates(l)
    expect(teammateOdds(l, ms[0].id)).toBeLessThan(teammateOdds(l, ms.at(-1)!.id))
  })
  it('refuses himself, a player not on his team, a cooldown, and a blocked state', () => {
    const l = active()
    expect(requestTeammateTrade(l, me(l).id)).toMatch(/\S/)
    const stranger = Object.values(l.players).find((q) => q.teamId && q.teamId !== me(l).teamId)!
    expect(requestTeammateTrade(l, stranger.id)).toMatch(/teammate/i)
    agentOf(l).cooldownUntil = l.day + 5
    expect(requestTeammateTrade(l, mates(l)[0].id)).toMatch(/break/)
    const l2 = active()
    l2.career!.offers = contractOffers(l2)
    expect(requestTeammateTrade(l2, mates(l2)[0].id)).toMatch(/\S/)
  })
  it('a granted request trades the teammate away and refreshes the roster', () => {
    const l = active()
    const target = mates(l)[3]
    const from = me(l).teamId!
    expect(requestTeammateTrade(l, target.id)).toBeNull()
    expect(weeklyAgent(l, fakeRng(0))).toBe('done')
    expect(target.teamId).not.toBe(from)
    expect(teamPlayers(l, from).length).toBeLessThanOrEqual(15)
    expect(agentOf(l).request).toBeNull()
    expect(agentOf(l).cooldownUntil).toBeGreaterThan(l.day)
  })
  it('a denied request costs a little trust and morale and sets the cooldown', () => {
    const l = active()
    const target = mates(l)[0]
    me(l).morale = 80
    ensureTrust(l)!.score = 50
    requestTeammateTrade(l, target.id)
    expect(weeklyAgent(l, fakeRng(0.999))).toBe('denied')
    expect(me(l).morale).toBeLessThan(80)
    expect(ensureTrust(l)!.score).toBeLessThan(50)
    expect(target.teamId).toBe(me(l).teamId)
    expect(agentOf(l).cooldownUntil).toBe(l.day + AGENT.deniedCooldown)
  })
  it('a target who left the team before resolution is denied without throwing', () => {
    const l = active()
    const target = mates(l)[0]
    requestTeammateTrade(l, target.id)
    target.teamId = Object.keys(l.teams).find((id) => id !== me(l).teamId)!
    expect(() => weeklyAgent(l, fakeRng(0))).not.toThrow()
    expect(agentOf(l).request).toBeNull()
  })
})

// ---- Final review fixes ----
describe('review fixes', () => {
  it('no offers (and no cost) on the last day the window is open: they could never be picked', () => {
    const l = active()
    makeStar(l)
    expect(requestTrade(l)).toBeNull()
    l.day = l.tradeDeadlineDay
    const t0 = ensureTrust(l)!.score
    expect(weeklyAgent(l, fakeRng(0.5))).not.toBe('offers')
    expect(agentOf(l).tradeOffers ?? null).toBeNull()
    expect(ensureTrust(l)!.score).toBe(t0)
    expect(agentOf(l).request).toBeNull()
    expect(agentOf(l).cooldownUntil).toBeUndefined()
  })
  it('a request that outlives the window ends with an explanation and no penalty', () => {
    const l = active()
    requestTrade(l)
    l.day = l.tradeDeadlineDay + 1
    const t0 = ensureTrust(l)!.score
    const m0 = me(l).morale
    weeklyAgent(l, fakeRng(0.5))
    expect(agentOf(l).request).toBeNull()
    expect(l.career!.log.at(-1)!.text).toMatch(/window/i)
    expect(ensureTrust(l)!.score).toBe(t0)
    expect(me(l).morale).toBe(m0)
  })
  it('a star whose request finds no legal package keeps it open without a penalty', () => {
    const l = active()
    makeStar(l)
    requestTrade(l)
    const t0 = ensureTrust(l)!.score
    const m0 = me(l).morale
    expect(weeklyAgent(l, fakeRng(0.5), () => [])).toBeNull()
    expect(agentOf(l).request).not.toBeNull()
    expect(agentOf(l).cooldownUntil).toBeUndefined()
    expect(ensureTrust(l)!.score).toBe(t0)
    expect(me(l).morale).toBe(m0)
  })
  it('a granted teammate request costs trust too', () => {
    const l = active()
    const target = mates(l)[3]
    ensureTrust(l)!.score = 50
    requestTeammateTrade(l, target.id)
    expect(weeklyAgent(l, fakeRng(0))).toBe('done')
    expect(ensureTrust(l)!.score).toBe(50 - AGENT.plainCost.trust)
  })
})
