import { RATING_KEYS, RATING_MAX, computeOvr, weightsForRatings } from '../player/ratings'
import type { Player, Position, Ratings } from '../types'

/** No MyCareer rating (start, max build or aged) ever sits below this — league players almost never do either. */
export const CAREER_FLOOR = 40

/** What a fresh 19-year-old MyCareer player reads. */
export const START_OVR = 68
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Weighted progress (0–1) of `cur` toward `max`; weights lean on the stats that define the build's archetype. */
export function progressOf(cur: Ratings, max: Ratings, pos: Position): number {
  const w = weightsForRatings(max, pos)
  let num = 0, den = 0
  for (const k of RATING_KEYS) {
    if (k === 'intangibles') continue // always 99 for the career player: never part of progress
    const span = max[k] - CAREER_FLOOR
    if (span <= 0) continue
    den += w[k]
    num += w[k] * clamp((cur[k] - CAREER_FLOOR) / span, 0, 1)
  }
  return den > 1e-9 ? num / den : 1
}

/** His max build before age took anything off: today's ceiling (`max`) plus the points lost for good (`lost`). */
export function refMax(b: { max: Ratings; lost?: Partial<Record<keyof Ratings, number>> }): Ratings {
  if (!b.lost) return b.max
  const out = { ...b.max }
  for (const [k, n] of Object.entries(b.lost)) out[k as keyof Ratings] += n ?? 0
  return out
}

/**
 * The followed player's Career OVR, anchored to the real league formula: it is `computeOvr` of his ratings, rescaled
 * linearly so his draft-night ratings read START_OVR and his max build reads exactly 99. So a displayed 80 plays like an
 * 80 in this league (the max build itself is sized so its real OVR is about 96-99, i.e. the rescale is gentle).
 */
export function careerOvr(p: Player): number {
  const b = p.careerBuild
  if (!b) return computeOvr(p.ratings, p.pos)
  const max = refMax(b)
  const start = {} as Ratings
  for (const k of RATING_KEYS) start[k] = k === 'intangibles' ? max[k] : Math.round(CAREER_FLOOR + b.startFraction * (max[k] - CAREER_FLOOR))
  const real0 = computeOvr(start, p.pos), real1 = computeOvr(max, p.pos), real = computeOvr(p.ratings, p.pos)
  if (real1 - real0 < 1) return progressOf(p.ratings, max, p.pos) >= 0.999 ? RATING_MAX : START_OVR
  const v = START_OVR + (RATING_MAX - START_OVR) * ((real - real0) / (real1 - real0))
  return Math.round(clamp(v, START_OVR - 10, RATING_MAX))
}

/** Overall at a lineup slot: the followed player's Career OVR (his slot fit is penalised by the caller), else the league formula at that slot. */
export function slotOvr(p: Player, slot: Position): number {
  if (p.careerBuild) return ovrOf(p)
  if (!memo) return computeOvr(p.ratings, slot)
  if (slot === p.pos) return ovrOf(p)
  let by = slotMemo!.get(p)
  if (!by) slotMemo!.set(p, (by = {}))
  return by[slot] ?? (by[slot] = computeOvr(p.ratings, slot))
}

/** Scoped OVR memo: inside `withOvrMemo` ratings must not change (a sim day's games, the AI's roster checks). Nests safely. */
let memo: Map<Player, number> | null = null
let slotMemo: Map<Player, Partial<Record<Position, number>>> | null = null
let derived: Map<string, Map<Player, unknown>> | null = null
let rosterIdx: { l: object; by: Map<string, Player[]>; ord: Map<string, number[]> } | null = null

function rosterIndex(l: { players: Record<string, Player> }) {
  if (!rosterIdx || rosterIdx.l !== l) {
    const by = new Map<string, Player[]>()
    const ord = new Map<string, number[]>()
    let n = 0
    for (const p of Object.values(l.players)) {
      n++
      if (p.retired || p.teamId == null) continue
      const arr = by.get(p.teamId)
      if (arr) {
        arr.push(p)
        ord.get(p.teamId)!.push(n)
      } else {
        by.set(p.teamId, [p])
        ord.set(p.teamId, [n])
      }
    }
    rosterIdx = { l, by, ord }
  }
  return rosterIdx
}

/**
 * Inside a memo scope: every non-retired player on `teamId` (league order), from one grouping pass over the league
 * instead of a scan per call. Every move of a player between teams must call `rostersChanged()`. Outside a scope: null.
 */
export function scopedRoster(l: { players: Record<string, Player> }, teamId: string): Player[] | null {
  if (!memo) return null
  return rosterIndex(l).by.get(teamId)?.slice() ?? []
}

/** Inside a memo scope: the players of two teams merged back into league order (what filtering `l.players` would give). Else null. */
export function scopedPlayersOf(l: { players: Record<string, Player> }, teamA: string, teamB: string): Player[] | null {
  if (!memo) return null
  const idx = rosterIndex(l)
  const a = idx.by.get(teamA) ?? [], b = teamB === teamA ? [] : idx.by.get(teamB) ?? []
  const oa = idx.ord.get(teamA) ?? [], ob = teamB === teamA ? [] : idx.ord.get(teamB) ?? []
  const out: Player[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && oa[i] < ob[j])) out.push(a[i++])
    else out.push(b[j++])
  }
  return out
}
/** A player changed team (or retired) or was added: drop the scoped roster index. */
export const rostersChanged = (): void => { rosterIdx = null }

/** Anything else derived purely from a player's stored fields (e.g. his archetype), kept for the memo scope; computed fresh outside one. */
export function derivedFor<T>(kind: string, p: Player, make: () => T): T {
  if (!derived) return make()
  let m = derived.get(kind)
  if (!m) derived.set(kind, (m = new Map()))
  let v = m.get(p) as T | undefined
  if (v === undefined) m.set(p, (v = make()))
  return v
}
export function withOvrMemo<T>(fn: () => T): T {
  if (memo) return fn()
  memo = new Map()
  slotMemo = new Map()
  derived = new Map()
  try {
    return fn()
  } finally {
    memo = null
    slotMemo = null
    derived = null
    rosterIdx = null
  }
}

/** Runs `fn` with the memo off (it may change ratings); the memo restarts empty afterwards. */
export function withoutOvrMemo<T>(fn: () => T): T {
  if (!memo) return fn()
  memo = null
  slotMemo = null
  derived = null
  rosterIdx = null
  try {
    return fn()
  } finally {
    memo = new Map()
    slotMemo = new Map()
    derived = new Map()
  }
}

/** The single overall seam: the followed player reads his Career OVR, everyone else the league formula. */
export function ovrOf(p: Player): number {
  if (!memo) return p.careerBuild ? careerOvr(p) : computeOvr(p.ratings, p.pos)
  let v = memo.get(p)
  if (v === undefined) memo.set(p, (v = p.careerBuild ? careerOvr(p) : computeOvr(p.ratings, p.pos)))
  return v
}
