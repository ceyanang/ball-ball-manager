import { memo, useMemo } from 'react'
import { ageFace, generateFace } from '../../engine/face/face'
import type { FaceLook } from '../../engine/face/look'
import { EYE, HAIR, SKIN, greyed, shade } from './colors'
import { Accessory, Brows, Ears, Eyes, FacialHair, HEADS, Hair, Mouth, Nose, OUTLINE } from './parts'

export interface FaceProps {
  seed: number
  age: number
  colors: { primary: string; secondary: string }
  size?: number
  jersey?: number
  title?: string
  /** A saved look (MyCareer builder); otherwise the face rolls from `seed`. */
  look?: FaceLook
}

function FaceImpl({ seed, age, colors, size = 64, jersey, title, look }: FaceProps) {
  const f = useMemo(() => ageFace(look ? { ...look, grey: 0, recede: 0 } : generateFace(seed), seed, age), [seed, age, look])
  const skin = SKIN[f.skin]
  const hair = greyed(HAIR[f.hairColor], f.grey)
  // Dyed hair (the newer colours) stays on the head; beards and brows stay natural.
  const natural = f.hairColor >= 8 ? 1 : f.hairColor
  const beard = greyed(HAIR[natural], f.grey)
  const browColor = greyed(shade(HAIR[natural], 0.15), f.grey * 0.8)
  return (
    <svg viewBox="0 0 100 120" width={size} height={size * 1.2} role="img" aria-label={title ?? 'Player portrait'}>
      {/* jersey */}
      <path d="M8,120 Q10,100 30,96 L50,104 L70,96 Q90,100 92,120 Z" fill={colors.primary} stroke={OUTLINE} strokeWidth={1.4} />
      <path d="M36,96 L50,108 L64,96" fill="none" stroke={colors.secondary} strokeWidth={4} strokeLinejoin="round" />
      {jersey !== undefined && (
        <text x={50} y={119} textAnchor="middle" fontSize={10} fontWeight={800} fill={colors.secondary} fontFamily="'Big Shoulders Display', sans-serif">{jersey}</text>
      )}
      {/* neck */}
      <path d="M40,78 L40,98 Q50,104 60,98 L60,78 Z" fill={shade(skin, 0.12)} stroke={OUTLINE} strokeWidth={1.4} />
      <Ears v={f.ears} skin={skin} />
      <path d={HEADS[f.head]} fill={skin} stroke={OUTLINE} strokeWidth={1.6} />
      <FacialHair v={f.facialHair} color={beard} />
      <Mouth v={f.mouth} />
      <Nose v={f.nose} skin={shade(skin, 0.08)} />
      <Eyes v={f.eyes} color={EYE[f.eyeColor]} />
      <Brows v={f.brows} color={browColor} />
      <Hair v={f.hair} color={hair} recede={f.recede} />
      <Accessory v={f.accessory} team={colors} />
    </svg>
  )
}

const sameLook = (a?: FaceLook, b?: FaceLook) => a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b))

/**
 * Every league update re-clones the league, so the `colors` and `look` objects are new each time even though the
 * face is the same: compare by value so the (many) portraits on a screen don't repaint on every sim day.
 */
export const Face = memo(FaceImpl, (a, b) =>
  a.seed === b.seed && a.age === b.age && a.size === b.size && a.jersey === b.jersey && a.title === b.title
  && a.colors.primary === b.colors.primary && a.colors.secondary === b.colors.secondary && sameLook(a.look, b.look))
