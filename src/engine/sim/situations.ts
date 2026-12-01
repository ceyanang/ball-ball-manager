import type { ArchetypeTendencies } from '../player/archetype'
import type { PlayStyle } from '../player/playStyle'
import type { Position, Ratings } from '../types'
import type { ShotZone } from './game'

export type SituationId = 'keyTop' | 'wing' | 'isolation' | 'paint' | 'postUp' | 'fastBreak' | 'pickAndRoll' | 'kickOut'
export const SITUATION_IDS: readonly SituationId[] = ['keyTop', 'wing', 'isolation', 'paint', 'postUp', 'fastBreak', 'pickAndRoll', 'kickOut']

/** One thing he can do in a situation. `group` drives the UI (shots and moves are buttons, passes open the teammate menu). */
export interface OptionDef { id: string; label: string; group: 'shot' | 'move' | 'pass'; zone?: ShotZone; needs?: (r: Ratings) => boolean }
export interface Situation { id: SituationId; name: string; scene: string; options: OptionDef[] }

const handle = (r: Ratings) => (r.ballHandle + r.speedWithBall) / 2
const O = {
  three: { id: 'pullUpThree', label: 'Take the three', group: 'shot', zone: 'three', needs: (r) => r.threePointShot >= 40 },
  mid: { id: 'midrange', label: 'Pull up for the middy', group: 'shot', zone: 'mid', needs: (r) => r.midRangeShot >= 40 },
  slash: { id: 'slash', label: 'Slash to the rim', group: 'move', needs: (r) => handle(r) >= 55 },
  layup: { id: 'layup', label: 'Go for the layup', group: 'shot', zone: 'layup', needs: (r) => r.layup >= 45 },
  dunk: { id: 'dunk', label: 'Throw it down', group: 'shot', zone: 'driveDunk', needs: (r) => r.drivingDunk >= 60 && r.vertical >= 55 },
  close: { id: 'close', label: 'Soft touch in close', group: 'shot', zone: 'close', needs: (r) => r.closeShot >= 45 },
  standDunk: { id: 'standDunk', label: 'Standing dunk', group: 'shot', zone: 'standDunk', needs: (r) => r.standingDunk >= 55 },
  post: { id: 'post', label: 'Post shot', group: 'shot', zone: 'post', needs: (r) => r.postControl >= 45 || r.postHook >= 50 || r.postFade >= 50 },
  pass: { id: 'pass', label: 'Pass', group: 'pass' },
} satisfies Record<string, OptionDef>

export const SITUATIONS: Record<SituationId, Situation> = {
  keyTop: { id: 'keyTop', name: 'Top of the key', scene: 'You have the ball up top and the defence is set.', options: [O.three, O.mid, O.slash, O.pass] },
  wing: { id: 'wing', name: 'On the wing', scene: 'The ball swings to you on the wing.', options: [O.three, O.mid, O.slash, O.pass] },
  isolation: { id: 'isolation', name: 'Isolation', scene: 'Your defender is alone on an island with you.', options: [O.slash, O.mid, O.three, O.pass] },
  paint: { id: 'paint', name: 'In the paint', scene: 'You catch it right at the basket.', options: [O.standDunk, O.layup, O.close, O.post, O.pass] },
  postUp: { id: 'postUp', name: 'Post-up', scene: 'You have position on the block.', options: [O.post, O.close, O.layup, O.pass] },
  fastBreak: { id: 'fastBreak', name: 'Fast break', scene: 'You are running the floor with space ahead.', options: [O.dunk, O.layup, O.three, O.pass] },
  pickAndRoll: { id: 'pickAndRoll', name: 'Pick and roll', scene: 'The screen comes and the lane opens.', options: [O.three, O.mid, O.slash, O.pass] },
  kickOut: { id: 'kickOut', name: 'Catch and shoot', scene: 'The ball is kicked out to you.', options: [O.three, O.mid, O.slash, O.pass] },
}

const POS: Record<Position, Record<SituationId, number>> = {
  PG: { keyTop: 3, wing: 2, isolation: 2, paint: 0.4, postUp: 0.02, fastBreak: 1, pickAndRoll: 3, kickOut: 1 },
  SG: { keyTop: 2, wing: 3, isolation: 2, paint: 0.6, postUp: 0.05, fastBreak: 1, pickAndRoll: 2, kickOut: 2 },
  SF: { keyTop: 1.5, wing: 3, isolation: 2, paint: 1.2, postUp: 0.4, fastBreak: 1, pickAndRoll: 1, kickOut: 2 },
  PF: { keyTop: 0.8, wing: 1, isolation: 1, paint: 3, postUp: 2, fastBreak: 0.8, pickAndRoll: 1.2, kickOut: 1.5 },
  C: { keyTop: 0.2, wing: 0.3, isolation: 0.4, paint: 4, postUp: 3, fastBreak: 0.6, pickAndRoll: 1.5, kickOut: 1 },
}
const STYLE: Record<PlayStyle, Partial<Record<SituationId, number>>> = {
  smart: { pickAndRoll: 1.4, kickOut: 1.3 },
  offense: { isolation: 1.3, wing: 1.15 },
  allAround: {},
  power: { paint: 1.3, postUp: 1.3 },
  defensive: { fastBreak: 1.5 },
}

/** What he is asked about, most to least often: position × his archetype's zone habits (style already inside them) × a style nudge. */
export function situationWeights(pos: Position, t: Pick<ArchetypeTendencies, 'zoneMult'>, style: PlayStyle): Record<SituationId, number> {
  const [lay, dd, sd, close, post, mid, three] = t.zoneMult
  const perimeter = (mid + three) / 2
  const tend: Record<SituationId, number> = {
    keyTop: perimeter, wing: perimeter, kickOut: perimeter,
    isolation: (lay + dd + three) / 3, paint: (sd + close + lay) / 3, postUp: post,
    fastBreak: (lay + dd) / 2, pickAndRoll: 1,
  }
  const w = {} as Record<SituationId, number>
  for (const id of SITUATION_IDS) w[id] = POS[pos][id] * tend[id] * (STYLE[style][id] ?? 1)
  return w
}

/** Deterministic roll from (game seed, possession, attempt) — never touches the sim's Rng (its own salt, apart from `momentTriggers`). */
export function rollSituation(seed: number, possNo: number, attempt: number, w: Record<SituationId, number>): SituationId {
  let h = (seed ^ 0x6a09e667) >>> 0
  for (const v of [possNo, attempt, 0x1f83d9ab]) {
    h = Math.imul(h ^ (v >>> 0), 0x85ebca6b) >>> 0
    h = (h ^ (h >>> 13)) >>> 0
    h = Math.imul(h, 0xc2b2ae35) >>> 0
    h = (h ^ (h >>> 16)) >>> 0
  }
  const total = SITUATION_IDS.reduce((a, id) => a + Math.max(0, w[id]), 0)
  let x = (h / 4294967296) * total
  let last: SituationId = SITUATION_IDS[0]
  for (const id of SITUATION_IDS) {
    if (w[id] <= 0) continue
    last = id
    x -= w[id]
    if (x < 0) return id
  }
  return last
}

/** The options his ratings can back up (always the pass, and at least two in all). */
export function optionsFor(id: SituationId, r: Ratings): OptionDef[] {
  const all = SITUATIONS[id].options
  const ok = all.filter((o) => !o.needs || o.needs(r))
  // Short of two options, fall back to shots first (never hand a poor handler a slash just because it comes first).
  for (const o of [...all].sort((a, b) => Number(b.group === 'shot') - Number(a.group === 'shot'))) if (ok.length < 2 && !ok.includes(o)) ok.push(o)
  return all.filter((o) => ok.includes(o))
}
