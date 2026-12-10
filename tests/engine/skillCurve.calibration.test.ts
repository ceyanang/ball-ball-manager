import { describe, expect, it } from 'vitest'
import { leagueMeans } from './leagueStats'

/** League means before the skill curve (seeds 1–3 × 300 games; three volume re-measured 2026-12-10 after the shot-selection pass): the curve must keep them. */
const BASELINE = { ppg: 106.59, fgPct: 45.33, tpPct: 35.61, tpaPerTeamGame: 25.74 }

describe('skill curve calibration', () => {
  it('league means stay near baseline', () => {
    const m = leagueMeans([1, 2, 3], 300)
    expect(Math.abs(m.ppg / BASELINE.ppg - 1)).toBeLessThan(0.02)
    expect(Math.abs(m.tpaPerTeamGame / BASELINE.tpaPerTeamGame - 1)).toBeLessThan(0.02)
    expect(Math.abs(m.fgPct - BASELINE.fgPct)).toBeLessThan(0.6)
    expect(Math.abs(m.tpPct - BASELINE.tpPct)).toBeLessThan(0.6)
  }, 300000)
})

import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { computeOvr } from '../../src/engine/player/ratings'
import type { Player, Ratings } from '../../src/engine/types'

/** Plays `n` games of `who`'s team (alternating home/away) with `who` at `ratings`; returns his box totals and the team margin. */
function playAs(seed: number, pos: Player['pos'], ratings: (r: Ratings) => Ratings, n: number) {
  const l = createLeague({ seed, userTeamIndex: 0, name: 'C' })
  const me = Object.values(l.players).filter((p) => p.pos === pos && p.teamId).sort((a, b) => computeOvr(b.ratings, b.pos) - computeOvr(a.ratings, a.pos))[0]
  me.ratings = ratings(me.ratings)
  me.playStyle = 'allAround'
  const team = l.teams[me.teamId!]
  const opps = Object.values(l.teams).filter((t) => t !== team)
  const rng = Rng.fromSeed(seed)
  const tot = { pts: 0, ast: 0, reb: 0, stl: 0, blk: 0, tpm: 0, tpa: 0, margin: 0 }
  for (let g = 0; g < n; g++) {
    const o = opps[g % opps.length]
    const r = g % 2 ? simGame(team, o, l.players, l.coaches, rng) : simGame(o, team, l.players, l.coaches, rng)
    const b = r.box.find((x) => x.playerId === me.id)!
    tot.pts += b.pts; tot.ast += b.ast; tot.reb += b.oreb + b.dreb; tot.stl += b.stl; tot.blk += b.blk; tot.tpm += b.tpm; tot.tpa += b.tpa
    const mine = r.box.filter((x) => x.teamId === team.id).reduce((a, x) => a + x.pts, 0)
    const theirs = r.box.filter((x) => x.teamId !== team.id).reduce((a, x) => a + x.pts, 0)
    tot.margin += mine - theirs
  }
  return tot
}

const all = (r: Ratings, v: number): Ratings => Object.fromEntries(Object.keys(r).map((k) => [k, k === 'intangibles' ? r[k as keyof Ratings] : v])) as unknown as Ratings
const SHOOT: (keyof Ratings)[] = ['threePointShot', 'midRangeShot', 'shotIQ', 'freeThrow', 'offensiveConsistency']
const PAY: (keyof Ratings)[] = ['perimeterDefense', 'interiorDefense', 'steal', 'block', 'helpDefenseIQ', 'passPerception', 'defensiveConsistency', 'offensiveRebound', 'defensiveRebound', 'passVision', 'passIQ', 'passAccuracy', 'postControl', 'postHook', 'postFade', 'standingDunk']

describe('skill curve: what ratings are worth', () => {
  it('a 99 three is still elite: clearly better than an 80, and an 80 is a solid, above-average shooter', () => {
    const at = (v: number) => playAs(11, 'SG', (r) => ({ ...r, threePointShot: v }), 1500)
    const hi = at(99), mid = at(80)
    const pct = (t: { tpm: number; tpa: number }) => (100 * t.tpm) / t.tpa
    expect(pct(hi) - pct(mid)).toBeGreaterThanOrEqual(3.5)
    console.log('3P% at 99', pct(hi), 'at 80', pct(mid))
    expect(pct(mid)).toBeGreaterThanOrEqual(BASELINE.tpPct)
    expect(pct(mid)).toBeLessThanOrEqual(BASELINE.tpPct + 5)
  }, 300000)

  it('an all-80s wing is competitive with an equal-budget max-shooting specialist and is a real scorer', () => {
    const allRound = (r: Ratings) => all(r, 80)
    const specialist = (r: Ratings) => {
      const out = all(r, 80)
      let spent = 0
      for (const k of SHOOT) { const v = k === 'threePointShot' ? 99 : 95; spent += v - out[k]; out[k] = v }
      for (let i = 0; spent > 0; i++, spent--) out[PAY[i % PAY.length]] -= 1
      return out
    }
    const n = 3000
    const a = playAs(13, 'SF', allRound, n), s = playAs(13, 'SF', specialist, n)
    const impact = (t: typeof a) => t.pts + 1.5 * t.ast + 1.2 * t.reb + 2 * (t.stl + t.blk)
    console.log('all-80', JSON.stringify(a), 'specialist', JSON.stringify(s))
    // Team margin per game within 0.75 points of the specialist's (the sample's noise is ~0.3), and a real scorer.
    expect(a.margin / n).toBeGreaterThanOrEqual(s.margin / n - 0.75)
    // ~15 ppg: an 80-OVR wing who wins as much as the specialist scores like a solid starter, not a bench piece.
    expect(a.pts / n).toBeGreaterThanOrEqual(14)
    expect(impact(a)).toBeGreaterThanOrEqual(impact(s) * 0.85)
  }, 300000)
})

import type { GameTally } from '../../src/engine/badges/tally'

describe('skill curve: badge evidence keeps its rate', () => {
  it('the share of tight contests per zone stays where it was before the curve (Deadeye, Acrobat, Posterizer evidence)', () => {
    // Measured before the curve (seeds 1–2 × 300 games).
    const BEFORE: Record<string, number> = { layup: 0.473, driveDunk: 0.511, standDunk: 0.586, close: 0.403, post: 0.603, mid: 0.434, three: 0.474 }
    const a: Record<string, number> = {}, t: Record<string, number> = {}
    for (const seed of [1, 2]) {
      const l = createLeague({ seed, userTeamIndex: 0, name: 'T' })
      const ids = Object.keys(l.teams)
      for (let s = 1; s <= 300; s++) {
        const h = s % ids.length
        let w = (s * 7 + 3) % ids.length
        if (w === h) w = (h + 1) % ids.length
        const tally: Record<string, GameTally> = {}
        simGame(l.teams[ids[h]], l.teams[ids[w]], l.players, l.coaches, Rng.fromSeed(seed * 1000 + s), undefined, undefined, tally)
        for (const g of Object.values(tally)) for (const [z, zt] of Object.entries(g.zone)) { a[z] = (a[z] ?? 0) + zt.fga; t[z] = (t[z] ?? 0) + zt.tightA }
      }
    }
    for (const z of Object.keys(BEFORE)) expect(Math.abs(t[z] / a[z] - BEFORE[z]), z).toBeLessThan(0.04)
  }, 300000)
})
