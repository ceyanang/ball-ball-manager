import { STARTERS } from '../constants'
import type { Player } from '../types'
import { OFF_POS_PENALTY, SLOT_IDX, SLOTS, slotFit } from './rotation'

export interface SubInput {
  period: number
  minuteInPeriod: number
  periodMinutes: number
  elapsed: number
  gameMinutes: number
  margin: number
  onCourt: string[]
  sitting: string[]
  stint: Record<string, number>
  played: Record<string, number>
  target: Record<string, number>
  starters: string[]
  players: Record<string, Player>
  /** A blowout has started and the starters have not all come back yet. */
  blowoutSeen: boolean
  /** In-game energy 0–100 per player (missing → fresh). */
  energy?: Record<string, number>
  /** The GM planned these players for 0 minutes: they never check in (coach's decision), not even in garbage time. */
  dnp?: string[]
  /** How many of the opponent's starters are on the floor (missing → treated as a normal 2–3). */
  oppStarters?: number
}
export interface Swap { slot: number; out: string; in: string }

/** Tunables (the realism tests calibrate these). */
export const SUB = {
  /** A swap happens when its combined score clears this. */
  threshold: 2,
  /** Nobody comes out before this many straight minutes (unless a blowout/comeback shoves them). */
  minStint: 3,
  /** A sitter needs at least this many minutes owed vs the plan to come in. */
  minOwed: 1.5,
  /** Minutes ahead of plan tolerated before it counts toward resting a player. */
  aheadSlack: 3,
  /** Minutes of stint a player can take: base + stamina·scale. */
  allowBase: 7,
  allowStam: 6,
  /** Blowout: |margin| to start resting starters in Q3 / Q4+, and the margin under which they return. */
  blowoutQ3: 24,
  blowoutQ4: 20,
  blowoutReturn: 12,
  blowoutShove: 6,
  /** Clutch: last minutes of Q4/OT within this margin → no resting swaps. */
  clutchMinutes: 4,
  clutchMargin: 8,
  /**
   * Crunch time: the last `crunchMinutes` of Q4 while the game is still winnable (|margin| ≤ clutchMargin +
   * crunchPerMin·minutes left). The minutes plan stops mattering: rested starters return, and one only comes out
   * if he is gassed (energy under `crunchGassed`) — for the best-planned bench player, never a deep-bench body.
   */
  crunchMinutes: 8,
  crunchPerMin: 1.25,
  crunchGassed: 40,
  /** A sitting starter is ready to come back in crunch time once his energy is back to this. */
  crunchReady: 55,
  /**
   * Outside blowouts the coach never goes below `minStarters` starters on the floor (staggers the rests), and
   * keeps `minStartersVsStarters` on while the opponent has at least `oppStartersHeavy` of theirs out there.
   */
  minStarters: 1,
  minStartersVsStarters: 2,
  oppStartersHeavy: 4,
  /** In-score bonus for a starter when the floor is under `minStarters`. */
  floorPull: 4,
  /** A swap's score cost is the out-of-position penalty divided by this. */
  posCost: 4,
  /** Energy under which a player on the floor wants a breather, and the points per energy under it. */
  tiredOut: 55,
  tiredOutScale: 4,
  /** Energy under which a sitter is not ready to go back in yet, and the points per energy under it. */
  tiredIn: 60,
  tiredInScale: 5,
}

/**
 * Is the game decided enough (this late) that the coach rests the starters? In Q4 the bar falls with the clock:
 * `blowoutQ4` from the 6-minute mark on, a point higher per extra minute before that (pass `remaining`).
 */
export const isBlowout = (period: number, lead: number, remaining = 0): boolean =>
  period === 3 ? lead >= SUB.blowoutQ3 : period >= 4 && lead >= SUB.blowoutQ4 + Math.max(0, remaining - 6)

/** Late in Q4 and still a game: the coach plays to win, not to the minutes plan. */
export const isCrunch = (period: number, remaining: number, lead: number): boolean =>
  period === 4 && remaining <= SUB.crunchMinutes && lead <= SUB.clutchMargin + SUB.crunchPerMin * remaining

/**
 * Crunch-time swaps: ready starters come back for the bench players on the floor, and a gassed starter (not in
 * the last `clutchMinutes`) gets a breather from the sitter the plan trusts most at his spot.
 */
function crunchSwaps(i: SubInput, remaining: number): Swap[] {
  const en = (id: string) => i.energy?.[id] ?? 100
  const late = remaining <= SUB.clutchMinutes
  const ready = i.starters.filter((id) => late || en(id) >= SUB.crunchReady)
  const swaps = returnStarterSwaps(i.onCourt, ready, i.players)
  if (late) return swaps
  const court = [...i.onCourt]
  for (const w of swaps) court[w.slot] = w.in
  const used = new Set([...court, ...swaps.map((w) => w.out)])
  for (let slot = 0; slot < court.length && swaps.length < 2; slot++) {
    const out = court[slot]
    if (!i.starters.includes(out) || en(out) >= SUB.crunchGassed) continue
    let best: string | null = null, bestV = -Infinity
    for (const id of i.sitting) {
      if (used.has(id) || !i.players[id] || i.dnp?.includes(id) || i.starters.includes(id)) continue
      if (en(id) < SUB.tiredIn) continue
      const v = (i.target[id] ?? 0) + slotFit(i.players[id], SLOTS[Math.min(slot, 4)]) / 10
      if (v > bestV) { best = id; bestV = v }
    }
    if (!best) continue
    swaps.push({ slot, out, in: best })
    used.add(best)
    court[slot] = best
  }
  return swaps
}

/** Each sitting starter replaces the non-starter whose slot he fits best (up to `max` swaps). */
export function returnStarterSwaps(onCourt: string[], starters: string[], players: Record<string, Player>, max = STARTERS): Swap[] {
  const court = [...onCourt]
  const swaps: Swap[] = []
  for (const id of starters) {
    if (swaps.length >= max) break
    if (court.includes(id) || !players[id]) continue
    let slot = -1
    court.forEach((cur, k) => {
      if (starters.includes(cur)) return
      if (slot < 0 || slotFit(players[id], SLOTS[k]) > slotFit(players[id], SLOTS[slot])) slot = k
    })
    if (slot < 0) break
    swaps.push({ slot, out: court[slot], in: id })
    court[slot] = id
  }
  return swaps
}

/**
 * The coach's substitutions for the minute about to be played: 0–2 swaps, each replacing one on-court player with
 * a sitter, preferring the same or an adjacent position. Pure and RNG-free; ties go to earlier array order.
 */
export function chooseSubs(i: SubInput): Swap[] {
  if (!i.sitting.length) return []
  const remaining = i.periodMinutes - i.minuteInPeriod
  const lead = Math.abs(i.margin)
  // Late and close (any overtime minute too): the starters play the finish, no resting.
  if (lead <= SUB.clutchMargin && i.period >= 5) return returnStarterSwaps(i.onCourt, i.starters, i.players)
  if (isCrunch(i.period, remaining, lead)) return crunchSwaps(i, remaining)

  const share = i.gameMinutes > 0 ? i.elapsed / i.gameMinutes : 0
  const rest = isBlowout(i.period, lead, remaining)
  const comeback = i.blowoutSeen && i.period >= 3 && lead < SUB.blowoutReturn
  // Stagger the rests: outside a blowout at least `minStarters` starters stay on the floor.
  const want = (i.oppStarters ?? 0) >= SUB.oppStartersHeavy ? SUB.minStartersVsStarters : SUB.minStarters
  const floor = rest ? 0 : Math.min(want, i.starters.length)

  // Most minutes nobody is due out: bail before building anything.
  let anyOut = false
  for (let slot = 0; slot < i.onCourt.length; slot++) if (outScoreOf(i, i.onCourt[slot], share, rest, comeback) > 0) { anyOut = true; break }
  if (!anyOut) return []

  const court = [...i.onCourt]
  const sit = [...i.sitting]
  const sitBase = sit.map((id) => inBaseOf(i, id, share, rest, comeback))
  const swaps: Swap[] = []
  const used = new Set<string>()
  for (let round = 0; round < 2; round++) {
    let best: { slot: number; k: number; v: number } | null = null
    for (let slot = 0; slot < court.length; slot++) {
      const out = court[slot]
      if (used.has(out)) continue
      const o = outScoreOf(i, out, share, rest, comeback)
      if (!(o > 0)) continue
      const on = startersOnCourt(i, court)
      for (let k = 0; k < sit.length; k++) {
        if (used.has(sit[k])) continue
        const p = i.players[sit[k]]
        if (!p) continue
        // Never drop below the starter floor; under it, a starter checking in is pulled harder.
        const after = on - (i.starters.includes(out) ? 1 : 0) + (i.starters.includes(sit[k]) ? 1 : 0)
        if (after < floor && after <= on) continue
        const pull = on < floor && i.starters.includes(sit[k]) && !i.starters.includes(out) ? SUB.floorPull : 0
        const pen = OFF_POS_PENALTY[Math.abs(SLOT_IDX[p.pos] - SLOT_IDX[SLOTS[Math.min(slot, 4)]])]
        const base = o + inScore(sitBase[k], pull) - pen / SUB.posCost
        if (base < SUB.threshold) continue
        const v = base + slotFit(p, SLOTS[Math.min(slot, 4)]) / 100
        if (!best || v > best.v) best = { slot, k, v }
      }
    }
    if (!best) break
    const out = court[best.slot], inn = sit[best.k]
    swaps.push({ slot: best.slot, out, in: inn })
    used.add(out)
    used.add(inn)
    court[best.slot] = inn
    sit.splice(best.k, 1)
    sitBase.splice(best.k, 1)
  }
  return swaps
}

/** Minutes a player has played beyond his share of the plan so far. */
function aheadOf(i: SubInput, id: string, share: number): number {
  return (i.played[id] ?? 0) - (i.target[id] ?? 0) * share
}

/** How badly the coach wants `id` (on the floor) out: stint length, minutes ahead of plan, tiredness, blowout/comeback shoves. */
function outScoreOf(i: SubInput, id: string, share: number, rest: boolean, comeback: boolean): number {
  const stint = i.stint[id] ?? 0
  if (stint < SUB.minStint) {
    // Nobody comes out this early unless a blowout / comeback shoves him.
    if (!rest && !comeback) return -Infinity
    const isStarter = i.starters.includes(id)
    if (!((rest && isStarter) || (comeback && !isStarter))) return -Infinity
  }
  const stam = i.players[id]?.ratings.stamina ?? 50
  const allow = SUB.allowBase + SUB.allowStam * (stam / 99)
  const starter = (rest || comeback) && i.starters.includes(id)
  let s = Math.max(0, stint - allow) + Math.max(0, aheadOf(i, id, share) - SUB.aheadSlack)
  s += Math.max(0, SUB.tiredOut - (i.energy?.[id] ?? 100)) / SUB.tiredOutScale
  if (rest && starter) s += SUB.blowoutShove
  if (comeback && !starter) s += SUB.blowoutShove / 2
  return s
}

/** A sitter's pull before any floor bonus; the same for every slot, so it is worked out once per sitter. */
function inBaseOf(i: SubInput, id: string, share: number, rest: boolean, comeback: boolean): number {
  if (i.dnp?.includes(id)) return -Infinity
  const starter = (rest || comeback) && i.starters.includes(id)
  // A starter who has been rested for the blowout stays out; he only returns once the game tightens.
  if (rest && starter) return -Infinity
  let s = -aheadOf(i, id, share) - Math.max(0, SUB.tiredIn - (i.energy?.[id] ?? 100)) / SUB.tiredInScale
  if (rest && !starter) s += SUB.blowoutShove / 2
  if (comeback && starter) s += SUB.blowoutShove
  return s
}

function inScore(base: number, bonus: number): number {
  if (base === -Infinity) return -Infinity
  const s = base + bonus
  return s >= SUB.minOwed ? s : -Infinity
}

function startersOnCourt(i: SubInput, court: string[]): number {
  let n = 0
  for (let k = 0; k < court.length; k++) if (i.starters.includes(court[k])) n++
  return n
}
