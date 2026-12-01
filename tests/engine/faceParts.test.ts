import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FACE_VARIANTS } from '../../src/engine/face/face'
import { NEW_PART_START, newPartWeights, extendedFacialHairWeights, newFacialHairWeights, extendedHairWeights, newHairWeights, eyeColorWeights, eyeWeights, facialHairWeights, hairColorWeights, hairWeights, skinWeights } from '../../src/engine/face/tables'
import { HERITAGES } from '../../src/engine/face/heritage'
import { Accessory, Brows, Ears, Eyes, FacialHair, Hair, Mouth, Nose } from '../../src/ui/face/parts'

const render = (el: React.ReactElement) => renderToStaticMarkup(createElement('svg', null, el))
const team = { primary: '#123456', secondary: '#abcdef' }

describe('every face part renders', () => {
  it('all variants of every part draw (index 0 may be empty only for hair/facial hair/accessory)', () => {
    for (let v = 0; v < FACE_VARIANTS.ears; v++) expect(render(createElement(Ears, { v, skin: '#eebf98' }))).toContain('ellipse')
    for (let v = 0; v < FACE_VARIANTS.eyes; v++) expect(render(createElement(Eyes, { v, color: '#4a2c17' }))).toMatch(/<(path|ellipse|circle)/)
    for (let v = 0; v < FACE_VARIANTS.brows; v++) expect(render(createElement(Brows, { v, color: '#222' }))).toContain('path')
    for (let v = 0; v < FACE_VARIANTS.nose; v++) expect(render(createElement(Nose, { v, skin: '#eebf98' }))).toMatch(/<(path|ellipse|g)/)
    for (let v = 0; v < FACE_VARIANTS.mouth; v++) expect(render(createElement(Mouth, { v }))).toMatch(/<(path|ellipse|g)/)
    for (let v = 1; v < FACE_VARIANTS.hair; v++) {
      for (const recede of [0, 0.5, 1]) expect(render(createElement(Hair, { v, color: '#222', recede }))).toContain('path')
    }
    for (let v = 1; v < FACE_VARIANTS.facialHair; v++) expect(render(createElement(FacialHair, { v, color: '#222' }))).toMatch(/<(path|g)/)
    for (let v = 1; v < FACE_VARIANTS.accessory; v++) expect(render(createElement(Accessory, { v, team }))).toMatch(/<(path|rect|circle|g)/)
  })
})

describe('tables only reference real variants', () => {
  it('indices are in range and every bucket has hair variety', () => {
    const check = (k: keyof typeof FACE_VARIANTS, t: { map: Record<number, number> }) => {
      for (const i of Object.keys(t.map)) expect(Number(i)).toBeLessThan(FACE_VARIANTS[k])
    }
    for (const h of HERITAGES) for (const skin of [0, 4, 8, 11]) {
      check('skin', skinWeights(h)); check('eyes', eyeWeights(h)); check('facialHair', facialHairWeights(h))
      check('hair', hairWeights(h, skin)); check('hairColor', hairColorWeights(h, skin)); check('eyeColor', eyeColorWeights(h, skin))
      expect(Object.values(hairWeights(h, skin).map).filter((x) => x > 0).length).toBeGreaterThanOrEqual(6)
    }
  })
  it('new art exists and each bucket weights some of it', () => {
    expect(FACE_VARIANTS.hair).toBeGreaterThanOrEqual(36)
    expect(FACE_VARIANTS.eyes).toBeGreaterThanOrEqual(10)
    for (const h of ['asian', 'african', 'latino', 'european'] as const) {
      const newHair = Object.entries(hairWeights(h, 8).map).filter(([i, x]) => Number(i) >= 22 && x > 0)
      expect(newHair.length).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('hairstyles 46-69', () => {
  it('every hairstyle draws at every recede amount', () => {
    expect(FACE_VARIANTS.hair).toBe(70)
    for (let v = 46; v < 70; v++)
      for (const recede of [0, 0.5, 0.9, 1]) expect(render(createElement(Hair, { v, color: '#222', recede }))).toContain('path')
  })
  it('newHairWeights only names 46-69 and gives each heritage and skin real choice', () => {
    for (const h of HERITAGES) for (const skin of [0, 4, 8, 11]) {
      const t = newHairWeights(h, skin)
      const live = Object.entries(t.map).filter(([, x]) => x > 0)
      expect(live.length).toBeGreaterThanOrEqual(4)
      for (const [i] of live) { expect(Number(i)).toBeGreaterThanOrEqual(46); expect(Number(i)).toBeLessThanOrEqual(69) }
    }
  })
  it('extendedHairWeights mixes old and new styles in range', () => {
    for (const h of HERITAGES) {
      const t = extendedHairWeights(h, 5, 0)
      expect(Object.keys(t.map).some((i) => Number(i) >= 46)).toBe(true)
      expect(Object.keys(t.map).some((i) => Number(i) < 46)).toBe(true)
      for (const i of Object.keys(t.map)) expect(Number(i)).toBeLessThan(FACE_VARIANTS.hair)
    }
  })
})

describe('beards 14-25', () => {
  it('every beard draws, and new weights are heritage-specific in range', () => {
    expect(FACE_VARIANTS.facialHair).toBe(26)
    for (let v = 1; v < 26; v++) expect(render(createElement(FacialHair, { v, color: '#222' }))).toMatch(/<(path|g)/)
    const seen = new Set<string>()
    for (const h of HERITAGES) {
      const t = newFacialHairWeights(h)
      const live = Object.entries(t.map).filter(([, x]) => x > 0)
      expect(live.length).toBeGreaterThanOrEqual(5)
      for (const [i] of live) { expect(Number(i)).toBeGreaterThanOrEqual(14); expect(Number(i)).toBeLessThanOrEqual(25) }
      seen.add(JSON.stringify(t.map))
      const ext = extendedFacialHairWeights(h)
      expect(Object.keys(ext.map).some((i) => Number(i) >= 14)).toBe(true)
      for (const i of Object.keys(ext.map)) expect(Number(i)).toBeLessThan(26)
    }
    expect(seen.size).toBe(HERITAGES.length)
  })
})

describe('new head, eye, nose, mouth, brow and accessory art', () => {
  it('variant counts match the targets', () => {
    expect(FACE_VARIANTS).toMatchObject({ head: 11, eyes: 14, nose: 14, mouth: 15, brows: 11, accessory: 20, ears: 3, skin: 12 })
  })
  it('newPartWeights names only the new indices of each part', () => {
    for (const h of HERITAGES) {
      const t = newPartWeights(h)
      for (const part of Object.keys(NEW_PART_START) as (keyof typeof NEW_PART_START)[]) {
        const live = Object.entries(t[part].map).filter(([, x]) => x > 0)
        expect(live.length).toBeGreaterThanOrEqual(3)
        for (const [i] of live) { expect(Number(i)).toBeGreaterThanOrEqual(NEW_PART_START[part]); expect(Number(i)).toBeLessThan(FACE_VARIANTS[part]) }
      }
    }
  })
})
