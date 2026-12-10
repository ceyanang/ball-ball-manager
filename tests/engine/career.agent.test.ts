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
