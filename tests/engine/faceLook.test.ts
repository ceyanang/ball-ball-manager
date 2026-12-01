import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Rng } from '../../src/engine/rng'
import { FACE_VARIANTS, generateFace } from '../../src/engine/face/face'
import { HERITAGES, encodeHeritage } from '../../src/engine/face/heritage'
import { LOOK_PARTS, faceLook, lookOf, normalizeLook, randomLook, randomPart } from '../../src/engine/face/look'
import { Face } from '../../src/ui/face/Face'

const seed = encodeHeritage(12345, 'european')
const fb = faceLook(generateFace(seed))

describe('lookOf / normalizeLook', () => {
  it('uses the seed face when nothing is saved', () => expect(lookOf({ faceSeed: seed })).toEqual(fb))
  it('returns a valid saved look unchanged', () => {
    const mine = { ...fb, hair: 5, facialHair: 3 }
    expect(lookOf({ faceSeed: seed, face: mine })).toEqual(mine)
  })
  it('clamps junk to range and falls back for non-numbers', () => {
    const n = normalizeLook({ hair: 999, eyes: -3, nose: 2.5, mouth: 'x' }, fb)
    expect(n.hair).toBe(FACE_VARIANTS.hair - 1)
    expect(n.eyes).toBe(0)
    expect(n.nose).toBe(2)
    expect(n.mouth).toBe(fb.mouth)
    expect(normalizeLook('junk', fb)).toEqual(fb)
  })
})

describe('randomizers', () => {
  it('randomLook is deterministic and in range for every heritage', () => {
    for (const h of HERITAGES) {
      const a = randomLook(Rng.fromSeed(7), h), b = randomLook(Rng.fromSeed(7), h)
      expect(a).toEqual(b)
      for (const k of LOOK_PARTS) { expect(a[k]).toBeGreaterThanOrEqual(0); expect(a[k]).toBeLessThan(FACE_VARIANTS[k]) }
    }
  })
  it('randomPart changes only the named part', () => {
    for (const part of LOOK_PARTS) {
      const out = randomPart(Rng.fromSeed(3), fb, part, 'african')
      for (const k of LOOK_PARTS) if (k !== part) expect(out[k]).toBe(fb[k])
      expect(out[part]).toBeLessThan(FACE_VARIANTS[part])
    }
  })
})

describe('randomPart odds', () => {
  it('can give bald, clean-shaven and no extras, like the league rolls', () => {
    const rng = Rng.fromSeed(11)
    const rolls = (part: 'hair' | 'facialHair' | 'accessory') => Array.from({ length: 600 }, () => randomPart(rng, { ...fb, [part]: 3 }, part, 'european')[part])
    expect(rolls('hair').filter((v) => v === 0).length).toBeGreaterThan(10)
    const beard0 = rolls('facialHair').filter((v) => v === 0).length
    expect(beard0).toBeGreaterThan(200); expect(beard0).toBeLessThan(400)
    expect(rolls('accessory').filter((v) => v === 0).length).toBeGreaterThan(300)
  })
  it('asian faces can randomize into the new eyes', () => {
    const rng = Rng.fromSeed(5)
    const eyes = Array.from({ length: 600 }, () => randomPart(rng, { ...fb, skin: 2 }, 'eyes', 'asian').eyes)
    expect(eyes.some((v) => v >= 11)).toBe(true)
  })
})

describe('Face look prop', () => {
  const colors = { primary: '#123456', secondary: '#abcdef' }
  const draw = (look?: typeof fb) => renderToStaticMarkup(createElement(Face, { seed, age: 20, colors, look }))
  it('draws the saved look instead of the seed roll, and no look matches the seed roll', () => {
    expect(draw()).toBe(draw(fb))
    expect(draw({ ...fb, hair: 0 })).not.toBe(draw({ ...fb, hair: 22 }))
  })
})
