/// <reference lib="webworker" />
import { putSave } from '../save/db'
import { createHandler } from './handler'
import type { SaveAck, SimRequest } from './protocol'
import { createSaveScheduler } from './saveScheduler'

const handle = createHandler()
/** Requests (and writes) run one at a time. */
let queue: Promise<void> = Promise.resolve()
const saves = createSaveScheduler({
  savable: handle.savable,
  write: (t, league) => putSave(t.id, league, t.tab),
  ack: (ids, error) => { for (const id of ids) self.postMessage({ saved: id, ...(error && { error }) } satisfies SaveAck) },
  enqueue: (fn) => { queue = queue.then(fn) },
})

self.onmessage = (e: MessageEvent<SimRequest | { flush: true }>) => {
  const req = e.data
  if ('flush' in req) { queue = queue.then(saves.flush); return }
  queue = queue.then(async () => {
    await saves.before(req)
    const res = handle(req)
    self.postMessage(res)
    if (!req.save) return
    // A refused move changed nothing; a failed step has no league to write.
    if ('error' in res || 'gmError' in res || !handle.savable()) return void ack1(req.id)
    saves.after(req.id, req.save)
  })
}
const ack1 = (id: number) => self.postMessage({ saved: id } satisfies SaveAck)
