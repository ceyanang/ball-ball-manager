import { describe, expect, it } from 'vitest'
import { createCareerLeague } from '../../src/engine/career/create'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createLeague } from '../../src/engine/league/create'
import { FACE_VARIANTS } from '../../src/engine/face/face'
import { faceLook } from '../../src/engine/face/look'
import { generateFace } from '../../src/engine/face/face'
import { CURRENT_VERSION, migrateLeague } from '../../src/save/migrate'
import { parseImport } from '../../src/save/db'

const clone = () => JSON.parse(JSON.stringify(createLeague({ seed: 5, userTeamIndex: 1, name: 'T' })))

describe('v16 → v17 face field', () => {
  it('bumps the version and leaves players untouched', () => {
    const raw = clone(); raw.version = 16
    const ids = Object.keys(raw.players)
    const m = migrateLeague(raw)
    expect(CURRENT_VERSION).toBe(18)
    expect(m.version).toBe(18)
    expect(ids.every((id) => !('face' in m.players[id]))).toBe(true)
  })
  it('clamps a junk saved face and drops a non-object one', () => {
    const raw = clone()
    const [a, b] = Object.keys(raw.players)
    raw.players[a].face = { hair: 999 }
    raw.players[b].face = 'junk'
    const m = migrateLeague(raw)
    expect(m.players[a].face?.hair).toBe(FACE_VARIANTS.hair - 1)
    expect(Object.keys(m.players[a].face!)).toHaveLength(12)
    expect('face' in m.players[b]).toBe(false)
    expect(parseImport(JSON.stringify(raw)).players[a].face?.hair).toBe(FACE_VARIANTS.hair - 1)
  })
})

describe('career creation stores the look', () => {
  const build = { max: BUILD_TEMPLATES[0].max, pos: BUILD_TEMPLATES[0].pos, first: 'A', last: 'B', heightIn: 78 }
  it('saves a chosen look on the followed player only', () => {
    const look = { ...faceLook(generateFace(99)), hair: 9, facialHair: 4 }
    const l = createCareerLeague({ seed: 3, name: 'x', build: { ...build, look } })
    expect(l.players[l.career!.playerId].face).toEqual(look)
    const plain = createCareerLeague({ seed: 3, name: 'x', build })
    expect(plain.players[plain.career!.playerId].face).toBeUndefined()
  })
})
