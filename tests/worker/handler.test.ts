import { describe, expect, it } from 'vitest'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerPlayDay } from '../../src/engine/career/play'
import { Rng } from '../../src/engine/rng'
import type { League } from '../../src/engine/types'
import { createHandler } from '../../src/worker/handler'
import { applyPatch } from '../../src/worker/patch'
import type { SimResponse } from '../../src/worker/protocol'

const t = BUILD_TEMPLATES[0]
const opts = { stopOnOffer: true, pauseForEvents: true, watch: true }
/** A career league on the morning of a game where he gets at least two moments. */
function momentDay(): League {
  let l = createCareerLeague({ seed: 12, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  for (let i = 0; i < 80; i++) {
    let r = careerPlayDay(l, 'play', undefined, opts)
    let n = 0
    // Answer as the tests below do (last option): a different answer changes the rest of the game and its moments.
    while (r.kind === 'moment') { n++; r = careerPlayDay(r.league, 'play', r.prompt.options.at(-1)!.answer, opts) }
    if (n >= 2) return l
    l = careerPlayDay(l, 'sim').league
  }
  throw new Error('no game with two moments')
}
const ok = (r: SimResponse) => { if ('error' in r) throw new Error(r.error); return r }

describe('worker handler: MyCareer moments', () => {
  const day = momentDay()
  /** Reference: the engine answering each moment with its last option, watched. */
  const direct = () => {
    const out = []
    let r = careerPlayDay(day, 'play', undefined, opts)
    out.push(r)
    while (r.kind === 'moment') { r = careerPlayDay(r.league, 'play', r.prompt.options.at(-1)!.answer, opts); out.push(r) }
    return out
  }

  for (const precompute of [false, true]) {
    it(`answers by held key match the engine (${precompute ? 'served from background work' : 'worked out on demand'})`, () => {
      const queue: (() => void)[] = []
      const handle = createHandler((fn) => queue.push(fn))
      const ref = direct()
      let res = ok(handle({ id: 1, cmd: { type: 'careerDay', mode: 'play', watch: true }, league: structuredClone(day) }))
      let i = 0
      while (res.held) {
        const r = ref[i++]
        if (r.kind !== 'moment') throw new Error('engine finished early')
        expect(res.league).toBeUndefined()
        expect(res.moment).toEqual(r.prompt)
        expect(res.held.pending).toEqual(r.league.career!.pending)
        expect(res.watch).toEqual(r.watch)
        expect(queue.length).toBe(r.prompt.options.length)
        if (precompute) while (queue.length) queue.shift()!()
        else queue.length = 0
        res = ok(handle({ id: 2 + i, cmd: { type: 'careerAnswer', answer: r.prompt.options.at(-1)!.answer, watch: true }, heldKey: res.held.key }))
      }
      const last = ref[i]
      expect(last.kind).toBe('done')
      expect(i).toBeGreaterThanOrEqual(2)
      expect(res.league).toEqual(last.league)
      expect(res.watch).toEqual(last.watch)
    })
  }

  it('an unknown or replaced held key is stale, and a full league resets it', () => {
    const handle = createHandler(() => {})
    const first = ok(handle({ id: 1, cmd: { type: 'careerDay', mode: 'play', watch: true }, league: structuredClone(day) }))
    expect(first.held).toBeDefined()
    const ans = first.moment!.options[0].answer
    expect(handle({ id: 2, cmd: { type: 'careerAnswer', answer: ans, watch: true }, heldKey: first.held!.key + 99 })).toMatchObject({ stale: true })
    handle({ id: 3, cmd: { type: 'simDays', days: 1 }, league: structuredClone(day) })
    expect(handle({ id: 4, cmd: { type: 'careerAnswer', answer: ans, watch: true }, heldKey: first.held!.key })).toMatchObject({ stale: true })
  })
})

describe('worker handler: kept league', () => {
  it('a sim can start from the league of the last reply by key, and a wrong key is stale', async () => {
    const { createLeague } = await import('../../src/engine/league/create')
    const { simDays } = await import('../../src/engine/season/advance')
    const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'K' })
    const handle = createHandler(() => {})
    const r1 = ok(handle({ id: 1, cmd: { type: 'simDays', days: 2 }, league: structuredClone(l) }))
    expect(r1.kept).toBeTypeOf('number')
    // A step of play comes back as a patch on the league the app sent; the app rebuilds the worker's league from it.
    const after1 = applyPatch(l, r1.patch!)
    expect(JSON.stringify(after1)).toBe(JSON.stringify(handle.savable()))
    const r2 = ok(handle({ id: 2, cmd: { type: 'simDays', days: 1 }, keptKey: r1.kept }))
    // Same as simming three days in one go from the start.
    const direct = simDays(simDays(l, 2), 1)
    const after2 = applyPatch(after1, r2.patch!)
    expect(after2.day).toBe(direct.day)
    expect(JSON.stringify(after2.games)).toBe(JSON.stringify(direct.games))
    const stale = handle({ id: 3, cmd: { type: 'simDays', days: 1 }, keptKey: r1.kept })
    expect('error' in stale && stale.stale).toBe(true)
  })
})
