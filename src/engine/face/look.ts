import type { Rng } from '../rng'
import { FACE_VARIANTS, generateFace, type FaceSpec } from './face'
import { decodeHeritage, encodeHeritage, type Heritage } from './heritage'
import { eyeColorWeights, eyeWeights, extendedFacialHairWeights, extendedHairWeights, hairColorWeights, skinWeights, type W } from './tables'

/** A chosen face: the 12 part indices (greying and receding come from age). */
export type FaceLook = Omit<FaceSpec, 'grey' | 'recede'>
export type LookPart = keyof FaceLook

export const LOOK_PARTS: readonly LookPart[] = ['head', 'skin', 'ears', 'eyes', 'eyeColor', 'brows', 'nose', 'mouth', 'hair', 'hairColor', 'facialHair', 'accessory']

export const faceLook = (f: FaceSpec): FaceLook => Object.fromEntries(LOOK_PARTS.map((k) => [k, f[k]])) as FaceLook

/** Each part: finite integer clamped into range, anything else falls back. */
export function normalizeLook(raw: unknown, fallback: FaceLook): FaceLook {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const out = { ...fallback }
  for (const k of LOOK_PARTS) {
    const v = o[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(FACE_VARIANTS[k] - 1, Math.trunc(v)))
  }
  return out
}

/** The player's saved look, or the one his seed rolls. */
export function lookOf(p: { faceSeed: number; face?: FaceLook }): FaceLook {
  const rolled = faceLook(generateFace(p.faceSeed))
  return p.face ? normalizeLook(p.face, rolled) : rolled
}

export function randomLook(rng: Rng, heritage: Heritage): FaceLook {
  return faceLook(generateFace(encodeHeritage(rng.int(8, 2 ** 30), heritage)))
}

function weightsFor(part: LookPart, h: Heritage, look: FaceLook): W | null {
  switch (part) {
    case 'skin': return skinWeights(h)
    case 'eyes': return eyeWeights(h, look.skin)
    case 'eyeColor': return eyeColorWeights(h, look.skin)
    case 'hair': return extendedHairWeights(h, look.skin, look.head)
    case 'hairColor': return hairColorWeights(h, look.skin)
    case 'facialHair': return extendedFacialHairWeights(h)
    default: return null
  }
}

/** Re-rolls a single part with that heritage's odds (uniform for parts without a table). */
export function randomPart(rng: Rng, look: FaceLook, part: LookPart, heritage: Heritage): FaceLook {
  const n = FACE_VARIANTS[part]
  const t = weightsFor(part, heritage, look)
  const items = Array.from({ length: n }, (_, i) => i)
  const wt = t ? (i: number) => t.map[i] ?? t.rest ?? 0 : () => 1
  const v = items.every((i) => wt(i) <= 0) ? rng.int(0, n - 1) : rng.weighted(items, wt)
  return { ...look, [part]: v }
}

export { decodeHeritage }
