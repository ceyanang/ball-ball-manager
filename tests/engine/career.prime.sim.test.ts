import { describe, expect, it } from 'vitest'
import { simDays } from '../../src/engine/season/advance'
import { ovrOf } from '../../src/engine/career/careerOvr'
import { active } from './career.decline.test'
import type { League } from '../../src/engine/types'

const me = (l: League) => l.players[l.career!.playerId]
function run(star: boolean, prime: boolean, seed: number) {
  const l = active(seed)
  const p = me(l)
  if (star) p.ratings = { ...p.careerBuild!.max }
  p.age = 25
  if (prime) l.career!.prime = { startSeason: l.season, endSeason: l.season + 3, startAge: 25 }
  const before = { ...p.ratings }, ovr = ovrOf(p)
  const out = simDays(l, 70)
  const q = me(out)
  let gp = 0, pts = 0, reb = 0, ast = 0
  for (const s of Object.values(out.statLines)) if (s.playerId === p.id && s.season === out.season) { gp += s.gp; pts += s.pts; reb += s.oreb + s.dreb; ast += s.ast }
  return { ppg: pts / gp, rpg: reb / gp, apg: ast / gp, same: JSON.stringify(q.ratings) === JSON.stringify(before) && ovrOf(q) === ovr }
}

describe('prime boost in the sim', () => {
  it('about +20% scoring, +0.5 to 2.5 boards/dimes, ratings and OVR untouched', () => {
    const s = [11, 12, 13].map((seed) => ({ off: run(true, false, seed), on: run(true, true, seed) }))
    const avg = (f: (x: (typeof s)[number]) => number) => s.reduce((a, x) => a + f(x), 0) / s.length
    const ratio = avg((x) => x.on.ppg) / avg((x) => x.off.ppg)
    console.log('star ppg', avg((x) => x.off.ppg).toFixed(1), '->', avg((x) => x.on.ppg).toFixed(1), 'reb', avg((x) => x.off.rpg).toFixed(1), avg((x) => x.on.rpg).toFixed(1), 'ast', avg((x) => x.off.apg).toFixed(1), avg((x) => x.on.apg).toFixed(1))
    expect(ratio).toBeGreaterThanOrEqual(1.14)
    expect(ratio).toBeLessThanOrEqual(1.3)
    const dReb = avg((x) => x.on.rpg - x.off.rpg), dAst = avg((x) => x.on.apg - x.off.apg)
    expect(dReb + dAst).toBeGreaterThanOrEqual(0.5)
    expect(Math.max(dReb, dAst)).toBeLessThanOrEqual(2.5)
    for (const x of s) expect(x.on.same).toBe(true)
  }, 120_000)
  it('a role player gains fewer points than a star', () => {
    const role = run(false, true, 11).ppg - run(false, false, 11).ppg
    const star = run(true, true, 11).ppg - run(true, false, 11).ppg
    expect(role).toBeLessThan(star)
  }, 120_000)
})
