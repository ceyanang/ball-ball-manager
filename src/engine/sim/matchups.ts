/**
 * Man-to-man defence (pure, no Rng): who guards whom, which teammates can help him, and how much help they give.
 * Spec: docs/superpowers/specs/2026-12-03-matchup-defense-design.md
 */

/** A player as the matchup logic sees him: the PG..C slot he is playing (0..4) and his height in inches. */
export interface Body { slot: number; height: number }

export const MATCH = {
  /** Height gap (inches) a defender will give up before he would rather switch onto someone his size. */
  inchFree: 2,
  /** Assignment cost per inch of height gap beyond `inchFree` (one slot apart costs 1). */
  inchCost: 0.6,
  /** Teammates within this many inches count as neighbours for help, as do those one slot away. */
  nearInches: 2,
}

export const HELP = {
  /** Share of the gap up to a better neighbour that a 99 help-IQ neighbour closes (0 at 40 help IQ). */
  cover: 0.3,
  /** Flat rating added per help-IQ point of a neighbour above 70 (rotations, digs, tags). */
  flat: 0.1,
}

const PERMS5: number[][] = (() => {
  const out: number[][] = []
  const rec = (cur: number[], left: number[]) => {
    if (!left.length) { out.push(cur); return }
    for (let i = 0; i < left.length; i++) rec([...cur, left[i]], [...left.slice(0, i), ...left.slice(i + 1)])
  }
  rec([], [0, 1, 2, 3, 4])
  return out
})()

/** Cost of defender `d` guarding offensive player `o`. */
export function matchCost(o: Body, d: Body): number {
  return Math.abs(o.slot - d.slot) + MATCH.inchCost * Math.max(0, Math.abs(o.height - d.height) - MATCH.inchFree)
}

/**
 * For each offensive index, the index of the defender guarding him: the one-to-one pairing with the lowest total
 * cost (position first, then height). Ties keep the slot-for-slot pairing.
 */
export function assignMatchups(off: Body[], def: Body[]): number[] {
  if (off.length !== 5 || def.length !== 5) return off.map((_, i) => i % Math.max(1, def.length))
  const c = off.map((o) => def.map((d) => matchCost(o, d)))
  // Identity first so a tie keeps it (PERMS5[0] is the identity).
  let best = PERMS5[0], bestCost = Infinity
  for (const p of PERMS5) {
    const cost = c[0][p[0]] + c[1][p[1]] + c[2][p[2]] + c[3][p[3]] + c[4][p[4]]
    if (cost < bestCost - 1e-9) { best = p; bestCost = cost }
  }
  return [...best]
}

/** Each defender's help neighbours: teammates one slot away or of similar height. */
export function helpNeighbours(def: Body[]): number[][] {
  return def.map((a, i) =>
    def.flatMap((b, j) => (j !== i && (Math.abs(a.slot - b.slot) === 1 || Math.abs(a.height - b.height) <= MATCH.nearInches) ? [j] : [])),
  )
}

/**
 * Help a defender gets from his neighbours on one rating scale (`vals` are the live defensive ratings, `iq` their help
 * defense IQ): each neighbour closes part of the gap up to his own rating if he is better, plus a small flat amount
 * for a smart helper (negative for a poor one). Averaged over neighbours.
 */
export function helpFor(i: number, vals: number[], iq: number[], nb: number[][]): number {
  const n = nb[i]
  if (!n.length) return 0
  let s = 0
  for (const j of n) {
    const w = HELP.cover * Math.min(1, Math.max(0, (iq[j] - 40) / 59))
    s += w * Math.max(0, vals[j] - vals[i]) + (iq[j] - 70) * HELP.flat
  }
  return s / n.length
}
