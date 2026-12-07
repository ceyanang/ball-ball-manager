import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { askSalary, badgeValueBonus, playerValue } from '../../src/engine/gm/value'
import { ovr } from '../../src/engine/gm/cap'
import { onBadgeEarned } from '../../src/engine/stories/hooks'
import type { BadgeEvent } from '../../src/engine/badges/judge'
import type { Player } from '../../src/engine/types'

const talent = (o: number) => Math.max(0, o - 50) ** 2.3 / 100

describe('badge value bump', () => {
  const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'V' })
  const base = Object.values(l.players).find((p) => p.teamId && ovr(p) >= 80 && ovr(p) <= 85)!
  const at = (held: NonNullable<Player['badges']>['held']): Player => ({ ...base, age: 28, contract: null, injury: null, badges: { held } })
  const full = at({ deadeye: 4, catchShoot: 4, clamps: 4, dimer: 4, ftAce: 4, anchor: 4, agent3: 4, riseUp: 4 })
  const none = at({})

  it('a full 40-point set is worth about +2 OVR', () => {
    const o = ovr(base)
    expect(badgeValueBonus(full)).toBeCloseTo(talent(o + 2) - talent(o), 9)
    const gain = playerValue(l, full, 'contend') - playerValue(l, none, 'contend')
    expect(Math.abs(gain - (talent(o + 2) - talent(o)) * 1.15) / ((talent(o + 2) - talent(o)) * 1.15)).toBeLessThan(0.05)
  })
  it('no badges, no bump; the ask moves only a little', () => {
    expect(badgeValueBonus(none)).toBe(0)
    const a = askSalary(l, full), b = askSalary(l, none)
    expect(a).toBeGreaterThanOrEqual(b)
    expect(a / b).toBeLessThanOrEqual(1.04)
  })
})

describe('badge stories', () => {
  const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'V' })
  const cpu = Object.values(l.players).find((p) => p.teamId && p.teamId !== l.userTeamId)!
  const mine = Object.values(l.players).find((p) => p.teamId === l.userTeamId)!
  const ev = (playerId: string, tier: 1 | 2 | 3 | 4): BadgeEvent => ({ playerId, teamId: l.players[playerId].teamId, id: 'deadeye', tier, season: l.season, day: l.day, inSeason: true })

  it('a Gold makes one news item; a CPU Bronze makes none; the user gets an inbox note for any gain', () => {
    const rng = { ...l.rng }
    const n0 = l.news.length, i0 = l.inbox.length
    onBadgeEarned(l, [ev(cpu.id, 3)])
    expect(l.news.length - n0).toBe(1)
    expect(l.news.at(-1)!.kind).toBe('badge')
    onBadgeEarned(l, [ev(cpu.id, 1)])
    expect(l.news.length - n0).toBe(1)
    expect(l.inbox.length).toBe(i0)
    onBadgeEarned(l, [ev(mine.id, 1)])
    expect(l.inbox.length).toBe(i0 + 1)
    expect(l.rng).toEqual(rng)
  })
})
