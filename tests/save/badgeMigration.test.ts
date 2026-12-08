import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { CURRENT_VERSION, migrateLeague } from '../../src/save/migrate'
import { simDays } from '../../src/engine/season/advance'
import { seedBadges } from '../../src/engine/badges/seed'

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
    expect(CURRENT_VERSION).toBe(20)
    expect(m.version).toBe(20)
    expect(m.badgeTally).toEqual({})
    expect(m.badgeEvents).toEqual([])
  })
  it('new leagues start at v19 with an empty tally', () => {
    const l = createLeague({ seed: 1, userTeamIndex: 0, name: 'N' })
    expect(l.version).toBe(20)
    expect(l.badgeTally).toEqual({})
  })
})

describe('stored badge seeds', () => {
  it('a new league stores badges on every non-retired player', () => {
    const l = createLeague({ seed: 1, userTeamIndex: 0, name: 'N' })
    for (const p of Object.values(l.players)) if (!p.retired) expect(p.badges).toBeDefined()
  })
  it('a migrated save seeds every active player, stably', () => {
    const m = migrateLeague(v18())
    for (const p of Object.values(m.players)) if (!p.retired) expect(p.badges).toBeDefined()
    const again = migrateLeague(v18())
    for (const id of Object.keys(m.players)) expect(again.players[id].badges).toEqual(m.players[id].badges)
    const reload = migrateLeague(JSON.parse(JSON.stringify(m)))
    for (const id of Object.keys(m.players)) expect(reload.players[id].badges).toEqual(m.players[id].badges)
  })
  it('a mid-season v18 save is nudged by box scores without losing seeded badges', () => {
    const l = simDays(createLeague({ seed: 9, userTeamIndex: 0, name: 'M' }), 45) // 45 days: enough box-score sample that some rates clear a nudge (30 sat right at the edge)
    const raw = JSON.parse(JSON.stringify(l))
    raw.version = 18
    delete raw.badgeTally
    for (const p of Object.values(raw.players) as { badges?: unknown }[]) delete p.badges
    const m = migrateLeague(raw)
    let nudged = 0
    for (const p of Object.values(m.players)) {
      if (p.retired) continue
      const seed = seedBadges(p)
      for (const [id, t] of Object.entries(seed.held)) expect(p.badges!.held[id as keyof typeof seed.held]).toBeGreaterThanOrEqual(t!)
      if (JSON.stringify(seed.held) !== JSON.stringify(p.badges!.held)) nudged++
    }
    expect(nudged).toBeGreaterThan(0)
  })
})
