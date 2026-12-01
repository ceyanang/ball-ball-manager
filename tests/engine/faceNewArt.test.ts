import { describe, expect, it } from 'vitest'
import { FACE_VARIANTS, LEGACY_VARIANTS, generateFace, legacyFace, type VariantKey } from '../../src/engine/face/face'
import fixture from './fixtures/faceLegacy.json'

const KEYS = Object.keys(LEGACY_VARIANTS) as VariantKey[]

describe('new art joins random faces', () => {
  it('is deterministic and in range', () => {
    for (const s of fixture.seeds) {
      const f = generateFace(s)
      expect(f).toEqual(generateFace(s))
      for (const k of KEYS) { expect(f[k]).toBeGreaterThanOrEqual(0); expect(f[k]).toBeLessThan(FACE_VARIANTS[k]) }
    }
  })
  it('most hair stays the legacy pick; untouched parts equal the legacy roll', () => {
    let sameHair = 0, upgradedHair = 0, upgradedBeard = 0
    for (const s of fixture.seeds) {
      const g = generateFace(s), l = legacyFace(s)
      if (g.hair === l.hair) sameHair++
      else { upgradedHair++; expect(g.hair).toBeGreaterThanOrEqual(LEGACY_VARIANTS.hair) }
      if (g.facialHair !== l.facialHair) { upgradedBeard++; expect(g.facialHair).toBeGreaterThanOrEqual(LEGACY_VARIANTS.facialHair) }
      for (const k of ['skin', 'ears', 'eyeColor', 'hairColor'] as VariantKey[]) expect(g[k]).toBe(l[k])
      for (const k of ['head', 'eyes', 'nose', 'mouth', 'brows', 'accessory'] as VariantKey[]) if (g[k] !== l[k]) expect(g[k]).toBeGreaterThanOrEqual(LEGACY_VARIANTS[k])
    }
    expect(sameHair / fixture.seeds.length).toBeGreaterThan(0.55)
    expect(sameHair / fixture.seeds.length).toBeLessThan(0.95)
    expect(upgradedHair).toBeGreaterThan(0)
    expect(upgradedBeard).toBeGreaterThan(0)
  })
  it('bald, clean-shaven and no-accessory faces stay that way', () => {
    for (const s of fixture.seeds) {
      const g = generateFace(s), l = legacyFace(s)
      if (l.hair === 0) expect(g.hair).toBe(0)
      if (l.facialHair === 0) expect(g.facialHair).toBe(0)
      if (l.accessory === 0) expect(g.accessory).toBe(0)
    }
  })
})
