import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { simDays, simUntil } from '../../src/engine/season/advance'
import { executeTrade } from '../../src/engine/gm/trade'
import { TALLY_ZONES, tallyKey, type GameTally } from '../../src/engine/badges/tally'

describe('badge tally from the sim', () => {
  const l = createLeague({ seed: 4, userTeamIndex: 0, name: 'T' })
  const [a, b] = Object.values(l.teams)

  it('tally matches the box', () => {
    for (let s = 1; s <= 5; s++) {
      const t: Record<string, GameTally> = {}
      const r = simGame(a, b, l.players, l.coaches, Rng.fromSeed(s), undefined, undefined, t)
      for (const line of r.box) {
        const z = t[line.playerId].zone
        const sum = (f: 'fga' | 'fgm' | 'dfga' | 'dfgm') => TALLY_ZONES.reduce((acc, k) => acc + z[k][f], 0)
        expect(sum('fga')).toBe(line.fga)
        expect(sum('fgm')).toBe(line.fgm)
        expect(z.three.fga).toBe(line.tpa)
        expect(z.three.fgm).toBe(line.tpm)
        expect(sum('dfga')).toBe(line.dfga)
        expect(sum('dfgm')).toBe(line.dfgm)
        expect(t[line.playerId].min).toBe(line.min)
        let astM = 0
        for (const k of TALLY_ZONES) { expect(z[k].astM).toBeLessThanOrEqual(z[k].fgm); expect(z[k].tightM).toBeLessThanOrEqual(z[k].tightA); astM += z[k].astM }
        expect(astM).toBeLessThanOrEqual(line.fgm)
      }
      const asts = r.box.reduce((acc, x) => acc + x.ast, 0)
      const astM = Object.values(t).reduce((acc, x) => acc + TALLY_ZONES.reduce((q, k) => q + x.zone[k].astM, 0), 0)
      expect(astM).toBe(asts)
    }
  })

  it('tally does not change the game', () => {
    for (let s = 1; s <= 5; s++) {
      const plain = simGame(a, b, l.players, l.coaches, Rng.fromSeed(s))
      const rng = Rng.fromSeed(s)
      const withTally = simGame(a, b, l.players, l.coaches, rng, undefined, undefined, {})
      expect(JSON.stringify(withTally)).toBe(JSON.stringify(plain))
      const rng2 = Rng.fromSeed(s)
      simGame(a, b, l.players, l.coaches, rng2)
      expect(rng.state).toEqual(rng2.state)
    }
  })

  it('a player traded mid-season keeps one tally', () => {
    let lg = createLeague({ seed: 6, userTeamIndex: 0, name: 'T' })
    lg = simDays(lg, 12)
    const [ta, tb] = Object.keys(lg.teams).slice(1, 3)
    const x = lg.teams[ta].rotation.starters[0]
    const y = lg.teams[tb].rotation.starters[0]
    executeTrade(lg, { a: ta, b: tb, aGives: [{ kind: 'player', id: x }], bGives: [{ kind: 'player', id: y }] })
    lg = simDays(lg, 12)
    const lines = Object.values(lg.statLines).filter((s) => s.playerId === x && s.season === lg.season && !s.playoffs)
    expect(new Set(lines.map((s) => s.teamId)).size).toBe(2)
    const gp = lines.reduce((acc, s) => acc + (s.min > 0 ? s.gp : 0), 0)
    const t = lg.badgeTally[tallyKey(lg.season, false, x)]
    expect(t.games).toBe(gp)
    expect(t.zone.three.fga + t.zone.mid.fga + t.zone.layup.fga).toBeGreaterThan(0)
  })

  it('playoffs are kept separately', { timeout: 120_000 }, () => {
    let lg = createLeague({ seed: 8, userTeamIndex: 0, name: 'T' })
    lg = simUntil(lg, 'regularEnd')
    expect(Object.values(lg.badgeTally).some((t) => t.playoffs)).toBe(false)
    lg = simDays(lg, 3)
    expect(Object.values(lg.badgeTally).some((t) => t.playoffs && t.games > 0)).toBe(true)
    expect(Object.keys(lg.badgeTally).every((k) => k.startsWith(`${lg.season}:`))).toBe(true)
  })
})

describe('tally compaction', () => {
  it('older seasons keep zone splits only', async () => {
    const { compactTallies } = await import('../../src/engine/badges/tally')
    const { zoneSplits } = await import('../../src/ui/badgeView')
    const lg = simDays(createLeague({ seed: 6, userTeamIndex: 0, name: 'T' }), 5)
    const id = Object.values(lg.badgeTally)[0].playerId
    const before = zoneSplits(lg, id, lg.season, false)
    const size = JSON.stringify(lg.badgeTally).length
    compactTallies(lg, lg.season + 1)
    expect(JSON.stringify(lg.badgeTally).length).toBeLessThan(size / 2)
    expect(zoneSplits(lg, id, lg.season, false)).toEqual(before)
  })
})
