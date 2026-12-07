import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { migrateLeague } from '../../src/save/migrate'

describe('pastCareers (save v20)', () => {
  it('new leagues start at v20 with no past careers', () => {
    const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'P' })
    expect(l.version).toBe(20)
    expect(l.pastCareers).toEqual([])
  })
  it('a v19 save migrates to v20 with an empty pastCareers list', () => {
    const raw = structuredClone(createLeague({ seed: 3, userTeamIndex: 0, name: 'P' })) as unknown as Record<string, unknown>
    raw.version = 19
    delete raw.pastCareers
    const l = migrateLeague(raw)
    expect(l.version).toBe(20)
    expect(l.pastCareers).toEqual([])
  })
})
