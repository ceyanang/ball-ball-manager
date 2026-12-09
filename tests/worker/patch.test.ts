import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { CATALOG, CAREER_EVENTS } from '../../src/engine/events/catalog'
import { answerEvent } from '../../src/engine/events/engine'
import type { EventCtx, EventDef } from '../../src/engine/events/types'
import { committed, ovr } from '../../src/engine/gm/cap'
import { fillRoster } from '../../src/engine/gm/roster'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simDays } from '../../src/engine/season/advance'
import type { League } from '../../src/engine/types'
import { createHandler } from '../../src/worker/handler'
import { runMutation } from '../../src/worker/mutations'
import { playerSeasonStats } from '../../src/engine/stats/stats'
import { applyPatch } from '../../src/worker/patch'
import type { SimCommand, SimResponse } from '../../src/worker/protocol'

const ok = (r: SimResponse) => { if ('error' in r) throw new Error(r.error); return r }
const json = (l: League) => JSON.stringify(l)

/** What the app does with a reply: rebuild the league from a patch (or take it whole). */
const rebuild = (base: League, r: ReturnType<typeof ok>): League => (r.patch ? applyPatch(base, r.patch) : r.league!)

describe('sim patches', () => {
  it('rebuild exactly the league the worker ended with, step after step through two seasons', () => {
    const handle = createHandler()
    let mine = createLeague({ seed: 7, userTeamIndex: 3, name: 'P' })
    let kept: number | undefined
    let patched = 0, whole = 0, patchBytes = 0, wholeBytes = 0
    const run = (cmd: SimCommand) => {
      const sent = kept === undefined
      // Messages are copies, as postMessage makes them.
      const r = ok(structuredClone(handle({ id: 1, cmd, ...(sent ? { league: structuredClone(mine) } : { keptKey: kept }) })))
      const next = rebuild(mine, r)
      expect(json(next), `${cmd.type} on day ${mine.day} of season ${mine.season} (${mine.phase})`).toBe(json(handle.savable()!))
      if (r.patch) { patched++; patchBytes += JSON.stringify(r.patch).length } else { whole++; wholeBytes += json(next).length }
      mine = next
      kept = r.kept
      return r
    }
    // A season of single days (the pop-up path), a week, then to the end of the playoffs and through the offseason.
    for (let i = 0; i < 12; i++) run({ type: 'simDays', days: 1 })
    run({ type: 'simDays', days: 7 })
    run({ type: 'simUntil', target: 'deadline' })
    run({ type: 'simUntil', target: 'regularEnd' })
    for (let i = 0; i < 3; i++) run({ type: 'watchDay' })
    run({ type: 'simUntil', target: 'playoffsEnd' })
    for (let i = 0; i < 40 && mine.offseason!.step !== 'ready'; i++) run({ type: 'offseason' })
    // The user's GM move (a full roster): the league changes in the app, so the next step sends it whole.
    mine = structuredClone(mine)
    fillRoster(mine, mine.userTeamId, 13)
    kept = undefined
    run({ type: 'offseason' })
    expect(mine.season).toBe(2)
    for (let i = 0; i < 5; i++) run({ type: 'simDays', days: 1 })
    run({ type: 'simUntil', target: 'event' })
    expect(patched).toBeGreaterThan(15)
    expect(whole).toBeGreaterThan(0) // the offseason can't be described by a patch
    expect(patchBytes / patched).toBeLessThan(wholeBytes / whole / 2)
  }, 120_000)

  it('a day mid-season sends a small part of the league', () => {
    const handle = createHandler()
    let l = createLeague({ seed: 5, userTeamIndex: 1, name: 'S' })
    l = simDays(l, 60)
    const r = ok(handle({ id: 1, cmd: { type: 'simDays', days: 1 }, league: structuredClone(l) }))
    expect(r.patch).toBeDefined()
    expect(r.league).toBeUndefined()
    expect(JSON.stringify(r.patch).length).toBeLessThan(json(l).length * 0.6)
    expect(r.patch!.games!.changed.length).toBeLessThan(20)
  })

  it('MyCareer days patch too', () => {
    const t = BUILD_TEMPLATES[0]
    const l = createCareerLeague({ seed: 12, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
    pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
    resolveCareerDraft(l, new Rng(l.rng))
    const handle = createHandler()
    let mine = l
    let kept: number | undefined
    for (let i = 0; i < 8; i++) {
      const r = ok(structuredClone(handle({ id: 1, cmd: { type: 'careerDay', mode: 'sim' }, ...(kept === undefined ? { league: structuredClone(mine) } : { keptKey: kept }) })))
      mine = rebuild(mine, r)
      kept = r.kept
      expect(json(mine)).toBe(json(handle.savable()!))
    }
  })
})

describe('worker moves (mutate)', () => {
  const GAMES = [{ won: true, margin: 20 }, { won: false, margin: 20 }, { won: true, margin: 2 }, { won: false, margin: 2 }]
  const ctxFor = (l: League, def: EventDef, userGame: EventCtx['userGame']): EventCtx => ({
    l, when: def.when, game: null, userGame,
    roster: committed(l, l.userTeamId).sort((a, b) => Number(!!a.injury) - Number(!!b.injury) || ovr(b) - ovr(a)),
  })
  const subjectsFor = (l: League, def: EventDef) => {
    for (const phase of def.playoffsOnly ? (['playoffs'] as const) : (['regular'] as const))
      for (const ug of def.when === 'postGame' ? GAMES : [null]) {
        const s = def.pick(ctxFor({ ...l, phase }, def, ug))
        if (s) return { s, phase }
      }
    return null
  }
  const withPending = (base: League, def: EventDef): League | null => {
    const found = subjectsFor(base, def)
    if (!found) return null
    const l = structuredClone(base)
    l.phase = found.phase
    l.events.pending = { eventId: def.id, season: l.season, phase: l.phase, day: l.day, subjects: found.s }
    return l
  }
  const career = (): League => {
    const t = BUILD_TEMPLATES[1]
    const l = createCareerLeague({ seed: 9, name: 'E', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 77 } })
    pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
    resolveCareerDraft(l, new Rng(l.rng))
    return l
  }

  it('answering any event of the catalog by patch gives exactly the league the engine gives', () => {
    const bases: [League, EventDef[]][] = [
      [createLeague({ seed: 3, userTeamIndex: 2, name: 'm' }), CATALOG],
      [simDays(createLeague({ seed: 4, userTeamIndex: 9, name: 'm' }), 30), CATALOG],
      [career(), CAREER_EVENTS],
    ]
    let answered = 0
    const touched = new Set<string>()
    for (const [base, defs] of bases) {
      for (const def of defs) {
        const l = withPending(base, def)
        if (!l) continue
        for (let c = 0; c < def.choices.length; c++) {
          const direct = structuredClone(l)
          const entry = answerEvent(direct, c)
          const viaWorker = structuredClone(l)
          const m = runMutation(viaWorker, { op: 'answerEvent', choice: c })
          expect(m.result, def.id).toEqual(entry)
          const rebuilt = applyPatch(l, structuredClone(m.patch))
          expect(json(rebuilt), `${def.id} choice ${c}`).toBe(json(direct))
          for (const k of Object.keys(m.patch.set ?? {})) touched.add(k)
          answered++
        }
      }
    }
    expect(answered).toBeGreaterThan(200)
    // Small: a pop-up never needs more than these keys and the players it touched.
    expect([...touched].sort()).toEqual([...touched].filter((k) => ['events', 'fans', 'chemistry', 'inbox', 'storySeq', 'career', 'news', 'social'].includes(k)).sort())
  }, 120_000)

  it('skip, frequency and favourite patch the same way', () => {
    const l = createLeague({ seed: 3, userTeamIndex: 2, name: 'm' })
    const pid = Object.keys(l.players)[0]
    for (const m of [
      { op: 'setEventFrequency', frequency: 'off' }, { op: 'toggleFavorite', playerId: pid }, { op: 'skipEvent' },
    ] as const) {
      const copy = structuredClone(l)
      const r = runMutation(copy, m)
      expect(json(applyPatch(l, r.patch))).toBe(json(copy))
    }
    const fav = structuredClone(l)
    fav.favoritePlayerIds = [pid]
    const r = runMutation(structuredClone(fav), { op: 'toggleFavorite', playerId: pid })
    expect(applyPatch(fav, r.patch).favoritePlayerIds).toEqual([])
  })

  it('the handler runs a move on the kept league, replies small, and the next sim reuses it', () => {
    const handle = createHandler()
    let l = createLeague({ seed: 3, userTeamIndex: 2, name: 'm' })
    l = simDays(l, 20)
    const def = CATALOG.find((d) => d.id === CATALOG.find((x) => withPending(l, x))!.id)!
    const pending = withPending(l, def)!
    const first = ok(handle({ id: 1, cmd: { type: 'simDays', days: 1 }, league: structuredClone(pending) }))
    let mine = rebuild(pending, first)
    mine.events.pending = pending.events.pending // (the sim may have moved on; ask about the same pop-up)
    // Put the pop-up on the worker's own league too by sending the league whole.
    const r = ok(handle({ id: 2, cmd: { type: 'mutate', mutation: { op: 'answerEvent', choice: 0 } }, league: structuredClone(mine) }))
    expect(r.league).toBeUndefined()
    expect(r.patch).toBeDefined()
    expect(r.result).toBeTruthy()
    mine = applyPatch(mine, r.patch!)
    expect(json(mine)).toBe(json(handle.savable()!))
    // The league the app holds is the one the worker keeps: the next sim names it by key.
    const next = ok(handle({ id: 3, cmd: { type: 'simDays', days: 1 }, keptKey: r.kept }))
    expect(rebuild(mine, next).day).toBeGreaterThanOrEqual(mine.day)
    // And a stale key is refused, so the app sends the league again.
    expect(handle({ id: 4, cmd: { type: 'simDays', days: 1 }, keptKey: r.kept })).toMatchObject({ stale: true })
  })
})

describe('stat index across patches', () => {
  it('a patched league answers season stats exactly like one indexed from scratch', () => {
    const handle = createHandler()
    let mine = simDays(createLeague({ seed: 9, userTeamIndex: 5, name: 'I' }), 20)
    const ids = Object.keys(mine.players)
    const stats = (l: League) => ids.map((id) => JSON.stringify([playerSeasonStats(l, id, l.season, false), playerSeasonStats(l, id, l.season, true)]))
    stats(mine) // builds (and caches) the index of the league the app holds
    let kept: number | undefined
    for (let i = 0; i < 6; i++) {
      const r = ok(handle({ id: i, cmd: { type: 'simDays', days: 2 }, ...(kept === undefined ? { league: structuredClone(mine) } : { keptKey: kept }) }))
      expect(r.patch).toBeDefined()
      mine = applyPatch(mine, r.patch!)
      kept = r.kept
      expect(stats(mine)).toEqual(stats(structuredClone(mine))) // the clone has a new statLines object: indexed from scratch
    }
  }, 60_000)
})
