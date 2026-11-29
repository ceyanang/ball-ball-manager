import { GAMES_PER_SEASON } from '../constants'
import type { League, Player } from '../types'
import { START_OVR, ovrOf } from './careerOvr'
import { karmaOf } from './rebirth'

/** How front offices project the MyCareer player's ceiling (his displayed POT stays 99 until 30). */
export const SCOUT = {
  /** OVR a season GMs assume before they have seen him grow... */
  priorRate: 2.5,
  /** ...trusted like this many seasons of real growth. */
  priorWeight: 1,
  /** Recent form: average impact this far above/below `formPar` moves the projected rate by up to ±`formMax` (share). */
  formPar: 10, formSpan: 10, formMax: 0.25,
  /** Players are projected to keep growing until this age. */
  peakAge: 27,
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * The ceiling GMs see: everyone's POT, except the followed player, whose 99 is a promise only he can see. For him
 * it is today's OVR plus his observed growth rate (OVR gained per season played since draft night, blended with a
 * modest prior while there is little to go on, nudged by recent form) carried on to `peakAge`. Feeds trade value and
 * salary asks only; never stored, never shown as his POT.
 */
export function scoutedPot(l: League, p: Player): number {
  const c = l.career
  if (!p.careerBuild || !c || c.playerId !== p.id || p.age >= 30) return p.pot
  const o = ovrOf(p)
  const seasons = (c.trust?.games ?? 0) / GAMES_PER_SEASON
  const observed = seasons > 0 ? (o - START_OVR - karmaOf(p)) / seasons : SCOUT.priorRate
  let rate = (SCOUT.priorRate * SCOUT.priorWeight + observed * seasons) / (SCOUT.priorWeight + seasons)
  const recent = c.trust?.recent ?? []
  if (recent.length) {
    const form = recent.reduce((a, b) => a + b, 0) / recent.length
    rate *= 1 + SCOUT.formMax * clamp((form - SCOUT.formPar) / SCOUT.formSpan, -1, 1)
  }
  const years = clamp(SCOUT.peakAge - p.age, 0, 10)
  return Math.round(clamp(o + Math.max(0, rate) * years, o, Math.max(o, p.pot)))
}
