import type { Heritage } from './heritage'

/** Sparse weights by variant index. Unlisted indices get `rest` (default 0 = never picked). */
export interface W { map: Record<number, number>; rest?: number }

const w = (map: Record<number, number>, rest = 0): W => ({ map, rest })

/** Skin tone indices run 0 (lightest) .. 11 (darkest). */
export function skinWeights(h: Heritage): W {
  switch (h) {
    case 'european': return w({ 0: 3, 1: 5, 2: 5, 3: 3.5, 4: 1, 5: 0.3 })
    case 'asian': return w({ 0: 3, 1: 5, 2: 5, 3: 3, 4: 2, 5: 0.4, 6: 0.2 })
    case 'latino': return w({ 0: 0.3, 1: 1.5, 2: 4, 3: 5, 4: 5, 5: 3.5, 6: 2, 7: 0.7, 8: 0.25 })
    case 'african': return w({ 5: 0.3, 6: 0.6, 7: 3, 8: 5, 9: 5, 10: 4, 11: 3 })
    default: return w({ 0: 1, 1: 2, 2: 3, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 3, 10: 2, 11: 1 })
  }
}

// Hair index guide: 22 bowl, 23 curtains, 24 undercut, 25 textured crop, 26 slick-back, 27 high-top, 28 waves, 29 short twists,
// 30 taper + curly top, 31 pompadour, 32 side part, 33 half-up bun, 34 curly top, 35 long wavy. Older art: 1-2 short, 3 flat-top, 4-5 afro, 6 curls, 7 waves, 8 lined fade, 9 mohawk, 10 top-knot,
// 11 long, 12 twists, 13 cornrows/braids, 14 side-swept, 15 spiky, 16 tall box, 17 receded sides, 18 bun, 19 long straight, 20 locs, 21 swoop.
const HAIR_TEXTURED = w({ 24: 1.5, 25: 0.5, 26: 1, 27: 4, 28: 5, 29: 3, 30: 4, 34: 1, 1: 5, 2: 4, 3: 2, 4: 3, 5: 2, 6: 3, 7: 3, 8: 5, 9: 0.5, 11: 0.4, 12: 4, 13: 5, 14: 0.5, 16: 4, 20: 4, 21: 1 })
const HAIR_STRAIGHT_ASIAN = w({ 22: 3, 23: 4, 24: 4, 25: 4, 26: 3, 1: 6, 2: 6, 3: 2, 7: 1, 8: 3, 9: 0.5, 10: 2, 11: 1, 14: 5, 15: 2, 16: 1, 17: 1, 18: 1, 19: 1, 21: 4 })
const HAIR_LATINO = w({ 24: 2, 25: 2, 26: 3, 28: 1, 30: 1, 31: 3, 32: 1, 34: 1.5, 1: 4, 2: 5, 3: 1, 4: 0.15, 6: 0.6, 7: 4, 8: 3, 10: 1, 11: 2, 12: 0.2, 13: 0.3, 14: 4, 15: 1, 16: 1, 18: 1, 19: 1.5, 20: 0.1, 21: 4 })
const HAIR_EUROPEAN = w({ 23: 2, 24: 3, 25: 3, 26: 2, 31: 1.5, 32: 5, 33: 2, 34: 2.5, 35: 2, 1: 3, 2: 5, 3: 2, 6: 2, 7: 2, 8: 1, 9: 1, 10: 2, 11: 2, 14: 5, 15: 2, 16: 1, 17: 1, 18: 1.5, 19: 2, 21: 4 })

const blend = (a: W, b: W, t: number): W => {
  const keys = new Set([...Object.keys(a.map), ...Object.keys(b.map)].map(Number))
  const map: Record<number, number> = {}
  for (const k of keys) map[k] = (a.map[k] ?? 0) * (1 - t) + (b.map[k] ?? 0) * t
  return { map, rest: 0 }
}

/** Heads with flat tops and boxy corners (HEADS[2], HEADS[6]): round-topped caps leave skin showing at the temples. */
export const SQUARE_HEADS = [2, 6]
/** Hair styles drawn to hug a square head: 36 crop, 37 fade box, 38 buzz, 39 side part, 40 jagged fringe, 41 curly box, 42 waves, 43 slick-back, 44 twists, 45 straight-fringe bowl. */
export const SQUARE_HAIR = [36, 37, 38, 39, 40, 41, 42, 43, 44, 45]
/** Round-topped cap styles that look like a receding hairline on a square head, so they are rare there. */
export const CAP_LIKE_HAIR = [1, 2, 6, 7, 8, 10, 12, 14, 18, 20, 21, 22, 23, 24, 25, 26, 28, 29, 30, 31, 32, 33, 34]

const SQ_AFRICAN = w({ 37: 5, 38: 3, 41: 3, 42: 4, 44: 3, 36: 1 })
const SQ_ASIAN = w({ 36: 4, 38: 2, 40: 4, 43: 3, 45: 4, 39: 1 })
const SQ_LATINO = w({ 36: 3, 37: 2, 38: 3, 39: 3, 41: 1, 42: 1, 43: 3 })
const SQ_EUROPEAN = w({ 36: 3, 38: 2, 39: 5, 40: 2, 41: 2, 43: 3, 45: 1 })

function squareFamily(h: Heritage, skin: number): W {
  switch (h) {
    case 'african': return SQ_AFRICAN
    case 'asian': return SQ_ASIAN
    case 'latino': return SQ_LATINO
    case 'european': return SQ_EUROPEAN
    default:
      if (skin >= 8) return SQ_AFRICAN
      if (skin >= 6) return blend(SQ_AFRICAN, SQ_LATINO, 0.4)
      if (skin >= 4) return blend(SQ_LATINO, SQ_EUROPEAN, 0.5)
      return SQ_EUROPEAN
  }
}

/** Square heads swap round caps for boxy styles of their own heritage; round heads never get the boxy styles. */
function forHead(base: W, h: Heritage, skin: number, head: number): W {
  const square = SQUARE_HEADS.includes(head)
  const map: Record<number, number> = {}
  for (const [k, v] of Object.entries(base.map)) {
    const i = Number(k)
    if (SQUARE_HAIR.includes(i)) continue
    map[i] = square && CAP_LIKE_HAIR.includes(i) ? v * 0.03 : v
  }
  if (square) {
    const fam = squareFamily(h, skin)
    const scale = 2 * Object.values(map).reduce((a, b) => a + b, 0) / Object.values(fam.map).reduce((a, b) => a + b, 0)
    for (const [k, v] of Object.entries(fam.map)) map[Number(k)] = v * scale
  }
  return { map, rest: 0 }
}

/** Hair depends on heritage and (for american) on skin tone: darker skin leans toward textured styles. */
export function hairWeights(h: Heritage, skin: number, head = 0): W {
  return forHead(baseHairWeights(h, skin), h, skin, head)
}

function baseHairWeights(h: Heritage, skin: number): W {
  switch (h) {
    case 'african': return HAIR_TEXTURED
    case 'asian': return HAIR_STRAIGHT_ASIAN
    case 'latino': return HAIR_LATINO
    case 'european': return HAIR_EUROPEAN
    default:
      if (skin >= 8) return blend(HAIR_TEXTURED, HAIR_EUROPEAN, 0.1)
      if (skin >= 6) return blend(HAIR_TEXTURED, HAIR_LATINO, 0.4)
      if (skin >= 4) return blend(HAIR_LATINO, HAIR_EUROPEAN, 0.5)
      return blend(HAIR_EUROPEAN, HAIR_TEXTURED, 0.04)
  }
}

// New art (46-69): 46-51 textured, 52-57 straight, 58-63 slick/curly/wavy, 64-69 light-hair friendly. All drawn to sit on round and square heads.
const NEW_HAIR_TEXTURED = w({ 46: 5, 47: 3, 48: 3, 49: 4, 50: 3, 51: 4 })
const NEW_HAIR_ASIAN = w({ 52: 4, 53: 5, 54: 2, 55: 3, 56: 3, 57: 4 })
const NEW_HAIR_LATINO = w({ 58: 4, 59: 2, 60: 3, 61: 4, 62: 2, 63: 3 })
const NEW_HAIR_EUROPEAN = w({ 64: 3, 65: 3, 66: 4, 67: 4, 68: 2, 69: 3 })

/** Weights over the new hairstyles only (indices 46-69), by heritage; american leans on skin tone like `hairWeights`. */
export function newHairWeights(h: Heritage, skin: number): W {
  switch (h) {
    case 'african': return NEW_HAIR_TEXTURED
    case 'asian': return NEW_HAIR_ASIAN
    case 'latino': return NEW_HAIR_LATINO
    case 'european': return NEW_HAIR_EUROPEAN
    default:
      if (skin >= 8) return blend(NEW_HAIR_TEXTURED, NEW_HAIR_EUROPEAN, 0.1)
      if (skin >= 6) return blend(NEW_HAIR_TEXTURED, NEW_HAIR_LATINO, 0.4)
      if (skin >= 4) return blend(NEW_HAIR_LATINO, NEW_HAIR_EUROPEAN, 0.5)
      return blend(NEW_HAIR_EUROPEAN, NEW_HAIR_TEXTURED, 0.04)
  }
}

const sumW = (t: W) => Object.values(t.map).reduce((a, b) => a + b, 0)
/** Old + new hairstyles together (new ones carry `share` of the total): used by the customizer's randomizer. */
export function extendedHairWeights(h: Heritage, skin: number, head: number, share = 0.35): W {
  const old = hairWeights(h, skin, head)
  const added = newHairWeights(h, skin)
  const scale = (sumW(old) * share) / (1 - share) / sumW(added)
  const map = { ...old.map }
  for (const [k, v] of Object.entries(added.map)) map[Number(k)] = v * scale
  return { map, rest: 0 }
}

/** Natural colours are 0-6; 8-11 are dyes (~2% total). */
const DYES = { 8: 0.5, 9: 0.5, 10: 0.5, 11: 0.5 }
export function hairColorWeights(h: Heritage, skin: number): W {
  const dark = h === 'african' || h === 'asian' || h === 'latino' || (h === 'american' && skin >= 7)
  if (dark) return w({ 0: 85, 1: 12, ...DYES })
  if (h === 'european') return w({ 0: 20, 1: 25, 2: 18, 3: 14, 4: 12, 5: 6, 6: 5, ...DYES })
  return w({ 0: 35, 1: 25, 2: 15, 3: 8, 4: 6, 5: 5, 6: 4, ...DYES })
}

/** Eye colours: 0-1 dark brown, 2 hazel, 3 blue, 4 green, 5 grey, 6 amber, 7 teal. */
export function eyeColorWeights(h: Heritage, skin: number): W {
  if (h === 'african' || h === 'asian' || (h === 'american' && skin >= 7)) return w({ 0: 6, 1: 6, 2: 0.5, 6: 0.5 })
  if (h === 'latino') return w({ 0: 6, 1: 5, 2: 2, 6: 1, 4: 0.3, 3: 0.2 })
  if (h === 'european') return w({ 0: 3, 1: 1, 2: 2, 3: 4, 4: 3, 5: 2, 6: 1, 7: 0.5 })
  return w({ 0: 5, 1: 4, 2: 2, 3: 2, 4: 1.5, 5: 1, 6: 1, 7: 0.4 })
}

/** Eye shapes. Asian: slightly narrower / sharper / gently upturned; never the closed-arc "line" eye (6). */
export function eyeWeights(h: Heritage, skin = 0): W {
  // Dot eyes (1) and closed arcs (6) disappear into the darkest skin tones, so keep them off those faces.
  const dark: Record<number, number> = skin >= 9 ? { 1: 0, 6: 0 } : {}
  if (h === 'asian') return w({ 0: 2, 1: 1, 2: 1.5, 3: 1.5, 4: 0.3, 5: 2, 7: 0.2, 8: 4, 9: 3, 10: 0.5, ...dark })
  return w({ 8: 0.3, 9: 0.15, ...dark }, 1)
}

/** Facial hair style weights: identical for every heritage (none is skewed toward moustache/goatee looks). Index 0 = none, handled in generateFace. */
export function facialHairWeights(_h: Heritage): W {
  return w({ 0: 0 }, 1)
}

/**
 * New beard styles (14-25): 14 chin-strap, 15 anchor, 16 balbo, 17 mutton chops, 18 handlebar, 19 french fork, 20 long pointed,
 * 21 braided, 22 light stubble, 23 heavy stubble, 24 soul patch + jaw line, 25 thin jaw-line beard. Unlike the old styles these differ by heritage.
 */
export function newFacialHairWeights(h: Heritage): W {
  switch (h) {
    case 'african': return w({ 14: 3, 15: 4, 16: 4, 17: 1.5, 18: 1, 19: 2, 20: 0.5, 21: 2, 22: 3, 23: 3, 24: 3, 25: 5 })
    case 'asian': return w({ 14: 3, 15: 3, 16: 2, 17: 0.5, 18: 1, 19: 2, 20: 0.5, 21: 0.3, 22: 5, 23: 2, 24: 4, 25: 3 })
    case 'latino': return w({ 14: 3, 15: 4, 16: 3, 17: 2, 18: 3, 19: 3, 20: 1, 21: 0.5, 22: 4, 23: 3, 24: 3, 25: 4 })
    case 'european': return w({ 14: 2, 15: 3, 16: 3, 17: 3, 18: 3, 19: 2, 20: 3, 21: 2, 22: 4, 23: 4, 24: 1.5, 25: 2 })
    default: return w({ 14: 3, 15: 3, 16: 3, 17: 2, 18: 2, 19: 2, 20: 1.5, 21: 1.5, 22: 4, 23: 3, 24: 2.5, 25: 3.5 })
  }
}

/** Old + new beards together for the customizer's randomizer (new ones carry `share` of the odds). */
export function extendedFacialHairWeights(h: Heritage, share = 0.35): W {
  const old = facialHairWeights(h)
  const oldTotal = Array.from({ length: 14 }, (_, i) => old.map[i] ?? old.rest ?? 0).reduce((a, b) => a + b, 0)
  const added = newFacialHairWeights(h)
  const scale = (oldTotal * share) / (1 - share) / Object.values(added.map).reduce((a, b) => a + b, 0)
  const map = { ...old.map }
  for (let i = 1; i < 14; i++) map[i] = old.map[i] ?? old.rest ?? 0
  for (const [k, v] of Object.entries(added.map)) map[Number(k)] = v * scale
  return { map, rest: 0 }
}

export type NewPart = 'head' | 'eyes' | 'nose' | 'mouth' | 'brows' | 'accessory'
/** Where each part's new art starts (the old variant count); new indices run to `FACE_VARIANTS[part] - 1`. */
export const NEW_PART_START: Record<NewPart, number> = { head: 8, eyes: 11, nose: 11, mouth: 12, brows: 8, accessory: 14 }

/** Weights over the new indices of head, eyes, nose, mouth, brows and accessories. Asian faces lean toward the soft, sleepy eye. */
export function newPartWeights(h: Heritage): Record<NewPart, W> {
  return {
    head: w({ 8: 1, 9: 1, 10: 1 }),
    eyes: h === 'asian' ? w({ 11: 0.3, 12: 3, 13: 1 }) : w({ 11: 1, 12: 1, 13: 1 }),
    nose: w({ 11: 1, 12: 1, 13: 1 }),
    mouth: w({ 12: 1, 13: 1, 14: 1 }),
    brows: w({ 8: 1, 9: 1, 10: 1 }),
    accessory: w({ 14: 1, 15: 1, 16: 1, 17: 1, 18: 1, 19: 1 }),
  }
}
