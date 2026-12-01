import { describe, expect, it } from 'vitest'
import { legacyFace } from '../../src/engine/face/face'
import fixture from './fixtures/faceLegacy.json'

describe('legacy face roll is frozen', () => {
  it('legacyFace matches the frozen fixture', () => {
    expect(fixture.seeds.length).toBe(200)
    fixture.seeds.forEach((s, i) => expect(legacyFace(s)).toEqual(fixture.faces[i]))
  })
})
