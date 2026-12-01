import { useMemo, useState } from 'react'
import { PARODY_TEAMS } from '../engine/data/teams'
import { HERITAGES, encodeHeritage, type Heritage } from '../engine/face/heritage'
import { FACE_VARIANTS, LEGACY_VARIANTS } from '../engine/face/face'
import { faceLook, type LookPart } from '../engine/face/look'
import { generateFace } from '../engine/face/face'
import { Rng } from '../engine/rng'
import { Face } from './face/Face'

/** Dev-only grid for eyeballing face variety, filterable by heritage. */
export function FaceGallery() {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
  const part = q.get('part') as LookPart | null
  if (part && part in FACE_VARIANTS) return <PartSheet part={part} from={Number(q.get('from') ?? LEGACY_VARIANTS[part])} recede={Number(q.get('recede') ?? 0)} />
  return <FaceLab />
}

function FaceLab() {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
  const initial = q.get('h') as Heritage | null
  const [h, setH] = useState<Heritage | 'all'>(initial && HERITAGES.includes(initial) ? initial : 'all')
  const rows = useMemo(() => {
    const rng = Rng.fromSeed(2026)
    return Array.from({ length: 60 }, () => {
      const raw = rng.int(1, 2 ** 31 - 1)
      return { seed: h === 'all' ? raw : encodeHeritage(raw, h), team: rng.pick(PARODY_TEAMS), num: rng.int(0, 99) }
    })
  }, [h])
  return (
    <div style={{ padding: 16 }}>
      <h1 style={{ fontFamily: "'Big Shoulders Display'", margin: '0 0 12px' }}>Face lab</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {(['all', ...HERITAGES] as const).map((x) => (
          <button key={x} onClick={() => setH(x)} style={{ fontWeight: x === h ? 800 : 400 }}>{x}</button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
        {rows.map((r) => (
          <div key={r.seed} style={{ display: 'flex', gap: 2, background: '#e9edf3', borderRadius: 8, padding: 4 }}>
            {[22, 30, 38].map((age) => (
              <Face key={age} seed={r.seed} age={age} colors={r.team} jersey={r.num} size={70} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** `#/dev/faces?part=hair&from=46`: every index from `from` up on round + square heads and light + dark skin. */
function PartSheet({ part, from, recede }: { part: LookPart; from: number; recede: number }) {
  const base = faceLook(generateFace(encodeHeritage(777, 'american')))
  const combos = [{ head: 0, skin: 3 }, { head: 2, skin: 3 }, { head: 0, skin: 9 }, { head: 2, skin: 9 }]
  const team = { primary: '#555b66', secondary: '#ffffff' }
  return (
    <div style={{ padding: 8, background: '#e9edf3', minHeight: '100vh' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 6 }}>
        {Array.from({ length: FACE_VARIANTS[part] - from }, (_, i) => from + i).map((v) => (
          <div key={v} style={{ display: 'flex', alignItems: 'center', gap: 2, background: '#fff', borderRadius: 8, padding: 4 }}>
            <b style={{ width: 24, fontSize: 12 }}>{v}</b>
            {combos.map((c) => <Face key={`${c.head}${c.skin}`} seed={8} age={recede ? 20 + recede * 15 : 20} look={{ ...base, hairColor: 0, facialHair: part === 'facialHair' ? base.facialHair : 0, ...c, [part]: v }} colors={team} size={70} />)}
          </div>
        ))}
      </div>
    </div>
  )
}
