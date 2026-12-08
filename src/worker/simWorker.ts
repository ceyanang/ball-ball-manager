/// <reference lib="webworker" />
import { createHandler } from './handler'
import type { SimRequest } from './protocol'

const handle = createHandler()
self.onmessage = (e: MessageEvent<SimRequest>) => { self.postMessage(handle(e.data)) }
