import { describe, expect, it } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simGame } from '../../src/engine/sim/game'
import { DEFAULT_MOMENT_RATE, MomentPause, type MomentAnswer, type MomentPlay, type MomentPrompt } from '../../src/engine/sim/moments'
import { SITUATION_IDS } from '../../src/engine/sim/situations'
import type { GameMods } from '../../src/engine/events/mods'
import type { GameResult, Player, Position } from '../../src/engine/types'

const l = createLeague({ seed: 21, userTeamIndex: 0, name: 'S' })
const teamIds = Object.keys(l.teams)
const baseMods = (): GameMods => ({ shooting: {}, defense: {}, energy: {}, sit: [], chemistry: {} })
const modsFor = (star: string, answers: MomentAnswer[], auto: boolean, plays?: MomentPlay[]): GameMods => ({ ...baseMods(), career: { playerId: star, rate: DEFAULT_MOMENT_RATE, answers, auto, ...(plays && { plays, marks: [] }) } })

/** Starters of a given position across the league, with their team index. */
const startersAt = (pos: Position, n: number) => {
  const out: { star: string; t: number }[] = []
  teamIds.forEach((tid, t) => { for (const id of l.teams[tid].rotation.starters) if (l.players[id].pos === pos && out.length < n) out.push({ star: id, t }) })
  return out
}
const sim = (star: string, t: number, seed: number, answers: MomentAnswer[], auto: boolean, players: Record<string, Player> = l.players, plays?: MomentPlay[]): GameResult =>
  simGame(l.teams[teamIds[t]], l.teams[teamIds[(t + 7) % teamIds.length]], players, l.coaches, Rng.fromSeed(900 + seed), plays ? [] : undefined, modsFor(star, answers, auto, plays))
function playOut(star: string, t: number, seed: number, pick: (p: MomentPrompt) => MomentAnswer, players?: Record<string, Player>) {
  const answers: MomentAnswer[] = [], prompts: MomentPrompt[] = [], plays: MomentPlay[] = []
  for (let g = 0; g < 200; g++) {
    try { plays.length = 0; return { result: sim(star, t, seed, answers, false, players, plays), prompts, plays } } catch (e) {
      if (!(e instanceof MomentPause)) throw e
      prompts.push(e.prompt); answers.push(pick(e.prompt))
    }
  }
  throw new Error('too many moments')
}
const first = (p: MomentPrompt) => p.options[0].answer
const weaken = (id: string, over: Record<string, number>): Record<string, Player> => {
  const pl = structuredClone(l.players)
  Object.assign(pl[id].ratings, over)
  return pl
}

describe('situation prompts in simGame', () => {
  it('every prompt names a situation, has >=2 options and a teammate pass menu that excludes him', () => {
    const { star, t } = startersAt('PG', 1)[0]
    let n = 0
    for (let s = 0; s < 6; s++) {
      for (const p of playOut(star, t, s, first).prompts) {
        n++
        expect(SITUATION_IDS).toContain(p.situation.id)
        expect(p.options.length).toBeGreaterThanOrEqual(2)
        const passes = p.options.filter((o) => o.group === 'pass')
        expect(passes.length).toBeGreaterThanOrEqual(1)
        for (const o of passes) {
          expect(o.target).toBeTruthy()
          expect(o.target).not.toBe(star)
          expect(l.players[o.target!].teamId).toBe(l.players[star].teamId)
          expect(o.coverage).toBeTruthy()
        }
      }
    }
    expect(n).toBeGreaterThan(5)
  })

  it('is deterministic: same seed and answers give the same game and prompts; a partial answer list re-asks the next prompt', () => {
    const { star, t } = startersAt('SG', 1)[0]
    const a = playOut(star, t, 3, first), b = playOut(star, t, 3, first)
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result))
    expect(JSON.stringify(a.prompts)).toBe(JSON.stringify(b.prompts))
    expect(a.prompts.length).toBeGreaterThan(1)
    try { sim(star, t, 3, [first(a.prompts[0])], false); throw new Error('no pause') } catch (e) {
      expect(e).toBeInstanceOf(MomentPause)
      expect(JSON.stringify((e as MomentPause).prompt)).toBe(JSON.stringify(a.prompts[1]))
    }
  })

  it('centers get paint/post situations, guards get perimeter ones', () => {
    const tally = (pos: Position, ids: string[]) => {
      let hit = 0, all = 0
      for (const { star, t } of startersAt(pos, 4)) for (let s = 0; s < 4; s++) for (const p of playOut(star, t, s, first).prompts) { all++; if (ids.includes(p.situation.id)) hit++ }
      return hit / all
    }
    expect(tally('C', ['paint', 'postUp'])).toBeGreaterThan(0.45)
    expect(tally('PG', ['keyTop', 'wing', 'isolation', 'pickAndRoll'])).toBeGreaterThan(0.45)
  })

  it('an elite defending team makes his looks worse than a bad one', () => {
    const { star, t } = startersAt('SG', 1)[0]
    const away = l.teams[teamIds[(t + 7) % teamIds.length]]
    const roster = (over: Record<string, number>) => { const pl = structuredClone(l.players); for (const id of Object.keys(pl)) if (pl[id].teamId === away.id) Object.assign(pl[id].ratings, over); return pl }
    const greens = (pl: Record<string, Player>) => {
      let g = 0, all = 0
      for (let s = 0; s < 8; s++) for (const p of playOut(star, t, s, first, pl).prompts) for (const o of p.options) if (o.group !== 'pass') { all++; if (o.look === 'green') g++ }
      return g / all
    }
    expect(greens(roster({ perimeterDefense: 99, interiorDefense: 99, agility: 99 }))).toBeLessThan(greens(roster({ perimeterDefense: 30, interiorDefense: 30, agility: 30 })))
  })

  it('bad passers get picked off more than elite passers', () => {
    const { star, t } = startersAt('PG', 1)[0]
    const pass = (p: MomentPrompt): MomentAnswer => p.options.find((o) => o.group === 'pass')!.answer
    const picked = (pl: Record<string, Player>) => { let n = 0; for (let s = 0; s < 14; s++) n += playOut(star, t, s, pass, pl).plays.filter((x) => x.ending === 'steal').length; return n }
    const bad = picked(weaken(star, { passAccuracy: 15, passIQ: 15, passVision: 15 }))
    expect(bad).toBeGreaterThan(0)
    expect(bad).toBeGreaterThan(picked(weaken(star, { passAccuracy: 99, passIQ: 99, passVision: 99 })))
  })
  it('weak handlers get stripped more than elite ones when they attack', () => {
    const { star, t } = startersAt('PG', 1)[0]
    const drive: (p: MomentPrompt) => MomentAnswer = () => ({ kind: 'drive' })
    const stripped = (pl: Record<string, Player>) => { let n = 0; for (let s = 0; s < 14; s++) n += playOut(star, t, s, drive, pl).plays.filter((x) => x.ending === 'strip').length; return n }
    const weak = stripped(weaken(star, { ballHandle: 15, speedWithBall: 15 }))
    expect(weak).toBeGreaterThan(0)
    expect(weak).toBeGreaterThan(stripped(weaken(star, { ballHandle: 99, speedWithBall: 99 })))
  })

  it('auto games never pause', () => {
    for (const { star, t } of startersAt('PF', 3)) expect(() => sim(star, t, 5, [], true)).not.toThrow()
  })

  it('anti-spam: auto picks are spread across answers for every position, differ by build, and prompts stay at a sane count', () => {
    const tops: Record<string, string> = {}
    for (const pos of ['PG', 'SG', 'SF', 'PF', 'C'] as Position[]) {
      const count: Record<string, number> = {}
      let all = 0, games = 0
      for (const { star, t } of startersAt(pos, 4)) {
        for (let s = 0; s < 10; s++) {
          const plays: MomentPlay[] = []
          sim(star, t, s, [], true, l.players, plays)
          games++
          for (const x of plays) { all++; const k = x.kind === 'pass' ? 'pass' : `${x.kind}:${x.zone}`; count[k] = (count[k] ?? 0) + 1 }
        }
      }
      const top = Math.max(...Object.values(count)) / all
      // The pass menu is on every prompt, so compare how they attack: the top scoring answer.
      tops[pos] = Object.entries(count).filter(([k]) => k !== 'pass').sort((a, b) => b[1] - a[1])[0][0]
      expect(top, `${pos} top share ${JSON.stringify(count)}`).toBeLessThan(0.7)
      expect(all / games, `${pos} prompts per game`).toBeGreaterThan(2)
      expect(all / games, `${pos} prompts per game`).toBeLessThan(8)
    }
    expect(tops.C, 'a center and a point guard favour different answers').not.toBe(tops.PG)
  })
})
