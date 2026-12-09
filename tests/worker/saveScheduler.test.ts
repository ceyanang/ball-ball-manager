import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { League } from '../../src/engine/types'
import { createSaveScheduler } from '../../src/worker/saveScheduler'

const A = { id: 'a', tab: 't' }
const B = { id: 'b', tab: 't' }

function setup() {
  let league: League | null = { name: 'one' } as League
  const writes: { id: string; name: string }[] = []
  const acked: number[] = []
  let queue: Promise<void> = Promise.resolve()
  const s = createSaveScheduler({
    savable: () => league,
    write: async (t, l) => { writes.push({ id: t.id, name: l.name }); return { written: Promise.resolve() } },
    ack: (ids) => acked.push(...ids),
    enqueue: (fn) => { queue = queue.then(fn) },
    quiet: 400,
    maxWait: 3000,
  })
  return { s, writes, acked, set: (l: League | null) => { league = l }, idle: () => queue }
}

describe('the worker defers and coalesces saves', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('writes once after the taps stop, with the latest league, and acknowledges every request it covers', async () => {
    const t = setup()
    for (let id = 1; id <= 5; id++) {
      await t.s.before({ save: A })
      t.set({ name: `after ${id}` } as League)
      t.s.after(id, A)
      await vi.advanceTimersByTimeAsync(150)
    }
    expect(t.writes).toEqual([]) // still tapping: nothing written yet
    expect(t.acked).toEqual([])
    await vi.advanceTimersByTimeAsync(500)
    await t.idle()
    expect(t.writes).toEqual([{ id: 'a', name: 'after 5' }])
    expect(t.acked).toEqual([1, 2, 3, 4, 5])
    expect(t.s.pending()).toBe(false)
  })

  it('never waits longer than the max for the oldest request', async () => {
    const t = setup()
    let now = 0
    const s = createSaveScheduler({ savable: () => ({ name: 'x' }) as League, write: async (tg, l) => { t.writes.push({ id: tg.id, name: l.name }); return { written: Promise.resolve() } }, ack: (ids) => t.acked.push(...ids), enqueue: () => {}, now: () => now, quiet: 400, maxWait: 3000 })
    s.after(1, A)
    now = 1000
    await s.before({ save: A })
    s.after(2, A)
    expect(t.writes).toHaveLength(0)
    now = 3500
    await s.before({ save: A })
    expect(t.writes).toHaveLength(1)
    expect(t.acked).toEqual([1, 2])
  })

  it('writes the old league first when a request brings its own, or is for another save', async () => {
    const t = setup()
    t.s.after(1, A)
    await t.s.before({ league: {} })
    expect(t.writes).toHaveLength(1)
    t.s.after(2, A)
    await t.s.before({ save: B })
    expect(t.writes).toHaveLength(2)
    expect(t.acked).toEqual([1, 2])
  })

  it('flush writes at once and clears the timer', async () => {
    const t = setup()
    t.s.after(7, A)
    await t.s.flush()
    expect(t.writes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(t.writes).toHaveLength(1)
    expect(t.acked).toEqual([7])
  })

  it('acknowledges without writing when there is no league left', async () => {
    const t = setup()
    t.s.after(1, A)
    t.set(null)
    await t.s.flush()
    expect(t.writes).toHaveLength(0)
    expect(t.acked).toEqual([1])
  })
})
