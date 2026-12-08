/// <reference lib="webworker" />
import { putSave } from '../save/db'
import { createHandler } from './handler'
import type { SaveAck, SimRequest } from './protocol'

const handle = createHandler()
/** Requests run one at a time; a save only holds up the next one until IndexedDB has its copy of the league. */
let queue: Promise<void> = Promise.resolve()
self.onmessage = (e: MessageEvent<SimRequest>) => {
  const req = e.data
  queue = queue.then(async () => {
    const res = handle(req)
    self.postMessage(res)
    if (!req.save) return
    const ack = (error?: string) => self.postMessage({ saved: req.id, ...(error && { error }) } satisfies SaveAck)
    const league = 'error' in res ? null : handle.savable()
    if (!league) return ack()
    try {
      const { written } = await putSave(req.save.id, league, req.save.tab)
      written.then(() => ack(), (err: unknown) => ack(err instanceof Error ? err.message : String(err)))
    } catch (err) { ack(err instanceof Error ? err.message : String(err)) }
  })
}
