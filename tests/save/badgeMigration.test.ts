import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { CURRENT_VERSION, migrateLeague } from '../../src/save/migrate'

const v18 = () => {
  const raw = JSON.parse(JSON.stringify(createLeague({ seed: 13, userTeamIndex: 2, name: 'T' })))
  raw.version = 18
  delete raw.badgeTally
  delete raw.badgeEvents
  for (const p of Object.values(raw.players) as { badges?: unknown }[]) delete p.badges
  return raw
}

describe('v18 → v19 badges migration', () => {
  it('adds an empty tally', () => {
    const m = migrateLeague(v18())
    expect(CURRENT_VERSION).toBe(19)
    expect(m.version).toBe(19)
    expect(m.badgeTally).toEqual({})
    expect(m.badgeEvents).toEqual([])
  })
  it('new leagues start at v19 with an empty tally', () => {
    const l = createLeague({ seed: 1, userTeamIndex: 0, name: 'N' })
    expect(l.version).toBe(19)
    expect(l.badgeTally).toEqual({})
  })
})
