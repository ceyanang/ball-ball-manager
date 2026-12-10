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
  for (const q of teamPlayers(l, me(l).teamId!)) if (q.id !== me(l).id) q.ratings = Object.fromEntries(Object.keys(q.ratings).map((k) => [k, 40])) as typeof q.ratings
}
const strongTeammates = (l: League) => {
  for (const q of teamPlayers(l, me(l).teamId!)) if (q.id !== me(l).id) q.ratings = Object.fromEntries(Object.keys(q.ratings).map((k) => [k, 99])) as typeof q.ratings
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
