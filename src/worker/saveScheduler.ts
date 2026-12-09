import type { League } from '../engine/types'
import type { SaveTarget } from './protocol'

/**
 * Saving the league costs a full copy of it (~100 ms+ on a phone), and the app asks for the next step the moment it has
 * a result: writing before taking the next request makes every tap wait for the last one's save. So a save waits until
 * requests stop coming (`quiet` ms) and then writes whatever the league has become by then; if taps never pause it is
 * forced once the oldest waiting request is `maxWait` ms old. Every request that asked for a save is acknowledged when
 * the write that covers it is committed, so the app's "save pending" state stays honest, and `flush` writes at once
 * (the app asks for it when the page is hidden or closing).
 */
export const SAVE_QUIET_MS = 400
export const SAVE_MAX_WAIT_MS = 3000

export interface SaveDeps {
  /** The league the app has after the last reply (null when there is none to write). */
  savable: () => League | null
  /** Starts a write; resolves once the league is handed over (it may change after), with `written` settling on commit. */
  write: (target: SaveTarget, league: League) => Promise<{ written: Promise<void> }>
  ack: (ids: number[], error?: string) => void
  /** Runs `fn` after the requests already queued (the worker's one-at-a-time chain). */
  enqueue: (fn: () => Promise<void>) => void
  now?: () => number
  quiet?: number
  maxWait?: number
}

interface Pending { target: SaveTarget; ids: number[]; since: number; timer: ReturnType<typeof setTimeout> }

export function createSaveScheduler(d: SaveDeps) {
  const now = d.now ?? Date.now
  const quiet = d.quiet ?? SAVE_QUIET_MS
  const maxWait = d.maxWait ?? SAVE_MAX_WAIT_MS
  let pending: Pending | null = null

  const arm = () => setTimeout(() => d.enqueue(flush), quiet)

  async function flush(): Promise<void> {
    const p = pending
    if (!p) return
    pending = null
    clearTimeout(p.timer)
    const league = d.savable()
    if (!league) return d.ack(p.ids)
    try {
      const { written } = await d.write(p.target, league)
      written.then(() => d.ack(p.ids), (err: unknown) => d.ack(p.ids, err instanceof Error ? err.message : String(err)))
    } catch (err) { d.ack(p.ids, err instanceof Error ? err.message : String(err)) }
  }

  return {
    flush,
    /** Call before handling a request: writes what is pending first when the request would replace the league it covers. */
    async before(req: { league?: unknown; heldKey?: number; save?: SaveTarget }): Promise<void> {
      if (pending && (req.league !== undefined || req.heldKey !== undefined || req.save?.id !== pending.target.id || now() - pending.since > maxWait)) await flush()
    },
    /** Call after replying to a request that asked for a save and left a league to write (`id`: the request). */
    after(id: number, save: SaveTarget): void {
      if (pending) { clearTimeout(pending.timer); pending.ids.push(id); pending.target = save; pending.timer = arm() }
      else pending = { target: save, ids: [id], since: now(), timer: arm() }
    },
    pending: () => pending !== null,
  }
}
