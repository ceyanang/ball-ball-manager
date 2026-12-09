import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLeague } from '../../src/engine/league/create'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { careerPlayDay } from '../../src/engine/career/play'
import { Rng } from '../../src/engine/rng'
import { createHandler } from '../../src/worker/handler'
import type { SimRequest } from '../../src/worker/protocol'

describe('worker client', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('rejects pending sims when the worker errors, and recovers with a fresh worker', async () => {
    let made = 0
    class BrokenWorker {
      onerror: ((e: unknown) => void) | null = null
      onmessage: ((e: unknown) => void) | null = null
      constructor() { made++ }
      postMessage() { setTimeout(() => this.onerror?.({ message: 'boom' })) }
      terminate() {}
    }
    vi.stubGlobal('Worker', BrokenWorker)
    vi.resetModules()
    const { runSim } = await import('../../src/worker/client')
    const l = createLeague({ seed: 1, userTeamIndex: 0, name: 'W' })
    await expect(runSim(l, { type: 'simDays', days: 1 })).rejects.toThrow()
    await expect(runSim(l, { type: 'simDays', days: 1 })).rejects.toThrow()
    expect(made).toBe(2)
  })
  it('runWatch resolves to the league and capture from the worker response', async () => {
    const l = createLeague({ seed: 1, userTeamIndex: 0, name: 'W' })
    const watch = { gameId: 'g1', log: [] }
    class OkWorker {
      onmessage: ((e: unknown) => void) | null = null
      postMessage(m: { id: number }) { setTimeout(() => this.onmessage?.({ data: { id: m.id, league: l, watch } })) }
      terminate() {}
    }
    vi.stubGlobal('Worker', OkWorker)
    vi.resetModules()
    const { runWatch } = await import('../../src/worker/client')
    await expect(runWatch(l)).resolves.toEqual({ league: l, watch })
  })
  it('MyCareer moments: answers name the held league, and the game ends exactly as the engine plays it', async () => {
    const t = BUILD_TEMPLATES[0]
    let l = createCareerLeague({ seed: 12, name: 'P', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
    pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
    resolveCareerDraft(l, new Rng(l.rng))
    const opts = { stopOnOffer: true, pauseForEvents: true, watch: true }
    for (let i = 0; i < 80 && careerPlayDay(l, 'play', undefined, opts).kind !== 'moment'; i++) l = careerPlayDay(l, 'sim').league
    const sent: SimRequest[] = []
    class LoopbackWorker {
      handle = createHandler((fn) => setTimeout(fn))
      onmessage: ((e: unknown) => void) | null = null
      postMessage(m: SimRequest) { sent.push(m); const copy = structuredClone(m); setTimeout(() => this.onmessage?.({ data: structuredClone(this.handle(copy)) })) }
      terminate() {}
    }
    vi.stubGlobal('Worker', LoopbackWorker)
    vi.resetModules()
    const { runCareerWatch } = await import('../../src/worker/client')
    let ref = careerPlayDay(l, 'play', undefined, opts)
    let r = await runCareerWatch(l, { mode: 'play' })
    let n = 0
    while (ref.kind === 'moment') {
      expect(r.moment).toEqual(ref.prompt)
      expect(r.league).toEqual(ref.league)
      const answer = ref.prompt.options[0].answer
      ref = careerPlayDay(ref.league, 'play', answer, opts)
      r = await runCareerWatch(r.league, { answer })
      n++
    }
    expect(r.moment).toBeNull()
    expect(r.league).toEqual(ref.league)
    expect(sent.length).toBe(n + 1)
    expect(sent.slice(1).every((m) => m.league === undefined && m.heldKey !== undefined)).toBe(true)
  })
  it('sims and small moves chain on the worker\'s kept league: only the first request carries it, replies are patches', async () => {
    const l = createLeague({ seed: 3, userTeamIndex: 0, name: 'K' })
    const sent: SimRequest[] = []
    const replies: unknown[] = []
    class LoopbackWorker {
      handle = createHandler(() => {})
      onmessage: ((e: unknown) => void) | null = null
      postMessage(m: SimRequest) { sent.push(m); const copy = structuredClone(m); setTimeout(() => { const r = structuredClone(this.handle(copy)); replies.push(r); this.onmessage?.({ data: r }) }) }
      terminate() {}
    }
    vi.stubGlobal('Worker', LoopbackWorker)
    vi.resetModules()
    const { runSim, runMutation } = await import('../../src/worker/client')
    const pid = Object.keys(l.players)[0]
    const a = await runSim(l, { type: 'simDays', days: 3 })
    const b = await runMutation(a, { op: 'toggleFavorite', playerId: pid })
    expect(b.league.favoritePlayerIds).toEqual([pid])
    const c = await runSim(b.league, { type: 'simDays', days: 2 })
    // The engine run straight through gives the same league.
    const { simDays } = await import('../../src/engine/season/advance')
    const direct = simDays(simDays(l, 3), 2)
    direct.favoritePlayerIds = [pid]
    expect(JSON.stringify(c)).toBe(JSON.stringify(direct))
    expect(sent.map((m) => [m.league !== undefined, m.keptKey !== undefined])).toEqual([[true, false], [false, true], [false, true]])
    expect(replies.every((r) => (r as { league?: unknown }).league === undefined)).toBe(true)
    // A league the app changed on its own is posted whole again.
    await runMutation({ ...c, day: c.day }, { op: 'skipEvent' })
    expect(sent[3].league).toBeDefined()
  })
})
