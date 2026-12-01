import { useRef, useState } from 'react'
import { Rng } from '../../../engine/rng'
import { FACE_VARIANTS } from '../../../engine/face/face'
import type { Heritage } from '../../../engine/face/heritage'
import { LOOK_PARTS, randomLook, randomPart, type FaceLook, type LookPart } from '../../../engine/face/look'
import { Face } from '../../face/Face'

export const PART_LABELS: Record<LookPart, string> = {
  head: 'Head shape', skin: 'Skin', ears: 'Ears', eyes: 'Eyes', eyeColor: 'Eye colour', brows: 'Brows',
  nose: 'Nose', mouth: 'Mouth', hair: 'Hair', hairColor: 'Hair colour', facialHair: 'Beard', accessory: 'Extras',
}
const NONE_AT_ZERO: LookPart[] = ['hair', 'facialHair', 'accessory']
const COLORS = { primary: '#555b66', secondary: '#ffffff' }
const PREVIEW_SEED = 8

/** MyCareer builder: a live portrait plus a picker for every face part. Each option previews itself on the current face. */
export function LookPicker({ look, onChange, heritage, seed }: { look: FaceLook; onChange: (l: FaceLook) => void; heritage: Heritage; seed: number }) {
  const [part, setPart] = useState<LookPart>('hair')
  const rolls = useRef(0)
  const rng = () => Rng.fromSeed((seed + ++rolls.current * 7919) >>> 0)
  const label = (v: number) => (v === 0 && NONE_AT_ZERO.includes(part) ? 'None' : `${PART_LABELS[part]} ${v + 1}`)
  return (
    <section className="stack cb-look" aria-label="Look">
      <h2 style={{ margin: 0 }}>Look</h2>
      <div className="row cb-look-top" style={{ gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <Face seed={PREVIEW_SEED} look={look} age={19} colors={COLORS} size={120} title="Your player" />
        <div className="stack" style={{ gap: '0.4rem' }}>
          <button type="button" className="btn" onClick={() => onChange(randomLook(rng(), heritage))}>Randomize all</button>
          <button type="button" className="btn" onClick={() => onChange(randomPart(rng(), look, part, heritage))}>Randomize {PART_LABELS[part].toLowerCase()}</button>
        </div>
      </div>
      <div className="chips cb-look-parts" role="tablist" aria-label="Face part">
        {LOOK_PARTS.map((k) => <button key={k} type="button" role="tab" aria-selected={part === k} className={`chip${part === k ? ' on' : ''}`} onClick={() => setPart(k)}>{PART_LABELS[k]}</button>)}
      </div>
      <div className="cb-look-grid" role="radiogroup" aria-label={PART_LABELS[part]}>
        {Array.from({ length: FACE_VARIANTS[part] }, (_, v) => (
          <button key={v} type="button" role="radio" aria-checked={look[part] === v} aria-label={label(v)} title={label(v)}
            className={`cb-look-opt${look[part] === v ? ' on' : ''}`} onClick={() => onChange({ ...look, [part]: v })}>
            <Face seed={PREVIEW_SEED} look={{ ...look, [part]: v }} age={19} colors={COLORS} size={44} />
          </button>
        ))}
      </div>
    </section>
  )
}
