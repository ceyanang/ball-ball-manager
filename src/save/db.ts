import { openDB, type IDBPDatabase } from 'idb'
import type { League } from '../engine/types'

/** `careerPeak`: the peak Career OVR of a finished MyCareer (null otherwise; missing on metas written before karma rebirth). */
export interface SaveMeta { id: string; name: string; teamName: string; season: number; updatedAt: number; careerPeak?: number | null }

import { SaveImportError } from './errors'
import { migrateLeague } from './migrate'
import { refreshAiRotations } from '../engine/season/advance'
import { startOffseason } from '../engine/gm/offseason'
import { Rng } from '../engine/rng'
import { finishedCareerPeak } from '../engine/career/rebirth'

export { SaveImportError }

let dbp: Promise<IDBPDatabase> | null = null
const db = () =>
  (dbp ??= openDB('ball-ball-manager', 1, {
    upgrade(d) {
      d.createObjectStore('meta', { keyPath: 'id' })
      d.createObjectStore('leagues')
    },
  }))

export async function listSaves(): Promise<SaveMeta[]> {
  const d = await db()
  const rows = (await d.getAll('meta')) as SaveMeta[]
  // Metas written before karma rebirth don't know whether their career is over: read each league once and fill it in.
  for (const m of rows) {
    if (m.careerPeak !== undefined) continue
    try {
      const league = (await d.get('leagues', m.id)) as League | undefined
      m.careerPeak = league ? finishedCareerPeak(league) : null
      await d.put('meta', m)
    } catch { m.careerPeak = null }
  }
  return rows.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function loadSave(id: string): Promise<League> {
  const league = (await (await db()).get('leagues', id)) as League | undefined
  if (!league) throw new Error(`No save named "${id}" was found.`)
  return reslotAiRotations(migrateLeague(league))
}

/** Other windows/tabs (or the installed app) with the same save open reload it after we write. */
const channel: BroadcastChannel | null = typeof BroadcastChannel === 'function' ? new BroadcastChannel('bbm-saves') : null
export const TAB_ID = Math.random().toString(36).slice(2)
export function onSaveWritten(fn: (id: string) => void): () => void {
  if (!channel) return () => {}
  const h = (e: MessageEvent) => { if (e.data?.tab !== TAB_ID && typeof e.data?.id === 'string') fn(e.data.id) }
  channel.addEventListener('message', h)
  return () => channel.removeEventListener('message', h)
}

export async function writeSave(id: string, league: League): Promise<void> {
  await (await putSave(id, league, TAB_ID)).written
}

/**
 * Starts writing a save: resolves once the league has been handed to IndexedDB (copied; it may change from then on),
 * with `written`, which settles when the write is committed. `tab` names the window the write is for, so that window's
 * own `onSaveWritten` ignores it (the sim worker writes on behalf of its window).
 */
export async function putSave(id: string, league: League, tab: string): Promise<{ written: Promise<void> }> {
  const d = await db()
  const team = league.teams[league.userTeamId]
  const meta: SaveMeta = { id, name: league.name, teamName: `${team.city} ${team.name}`, season: league.season, updatedAt: Date.now(), careerPeak: finishedCareerPeak(league) }
  const tx = d.transaction(['meta', 'leagues'], 'readwrite')
  const writes = Promise.all([tx.objectStore('meta').put(meta), tx.objectStore('leagues').put(league, id), tx.done])
  return { written: writes.then(() => { try { channel?.postMessage({ tab, id }) } catch { /* another tab simply won't refresh */ } }) }
}

/**
 * Background saving: the UI shows a sim result straight away and the write follows. Writes run one at a time in order,
 * and while one is running only the newest league per save waits behind it (older ones would be overwritten anyway).
 */
const waiting = new Map<string, { league: League; done: Array<{ ok: () => void; fail: (e: unknown) => void }> }>()
let chain: Promise<void> = Promise.resolve()
let inFlight = 0
/** True while a background save is still waiting or being written. */
export const savesPending = (): boolean => inFlight > 0
export function queueSave(id: string, league: League): Promise<void> {
  inFlight++
  return new Promise<void>((ok, fail) => {
    const w = waiting.get(id)
    if (w) { w.league = league; w.done.push({ ok, fail }); return }
    waiting.set(id, { league, done: [{ ok, fail }] })
    chain = chain.then(async () => {
      const job = waiting.get(id)!
      waiting.delete(id)
      try { await writeSave(id, job.league); job.done.forEach((d) => d.ok()) } catch (e) { job.done.forEach((d) => d.fail(e)) }
    })
  }).finally(() => { inFlight-- })
}
/**
 * A save written elsewhere (the sim worker writes sim results itself, off this thread): later saves queue behind it,
 * and it counts as pending until it settles.
 */
export function trackSave(written: Promise<void>): void {
  inFlight++
  const done = written.catch(() => { /* reported by whoever started it */ }).finally(() => { inFlight-- })
  chain = chain.then(() => done)
}
/** Resolves once every queued background save has been written (or failed). */
export function flushSaves(): Promise<void> {
  return chain
}

const LAST_KEY = 'bbm.lastSave'
/** The save this device last opened (so a reload reopens it, not just the most recently written one). */
export function lastOpenedSave(): string | null {
  try { return localStorage.getItem(LAST_KEY) } catch { return null }
}
export function rememberOpenedSave(id: string | null): void {
  try { if (id) localStorage.setItem(LAST_KEY, id); else localStorage.removeItem(LAST_KEY) } catch { /* private mode */ }
  // Ask the browser not to evict saves under storage pressure (iOS especially). Best effort.
  try { void navigator.storage?.persist?.() } catch { /* unsupported */ }
}

export async function deleteSave(id: string): Promise<void> {
  const d = await db()
  const tx = d.transaction(['meta', 'leagues'], 'readwrite')
  await Promise.all([tx.objectStore('meta').delete(id), tx.objectStore('leagues').delete(id), tx.done])
}

export function exportSave(league: League): Blob {
  return new Blob([JSON.stringify(league)], { type: 'application/json' })
}

const REQUIRED: (keyof League)[] = ['name', 'seed', 'rng', 'season', 'phase', 'day', 'userTeamId', 'teams', 'players', 'coaches', 'games', 'statLines']

export function parseImport(text: string): League {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new SaveImportError('This file isn’t a Ball Ball Manager save (it isn’t valid JSON).')
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    throw new SaveImportError('This file isn’t a Ball Ball Manager save.')
  const obj = migrateLeague(data) as unknown as Record<string, unknown>
  const missing = REQUIRED.filter((k) => !(k in obj))
  if (missing.length) throw new SaveImportError(`This save is missing data (${missing.join(', ')}), so it can’t be loaded.`)
  const broken = (what: string) => new SaveImportError(`This save is damaged (${what}), so it can’t be loaded.`)
  const isObj = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v)
  for (const k of ['teams', 'players', 'coaches', 'statLines', 'rng'] as const) if (!isObj(obj[k])) throw broken(k)
  if (!Array.isArray(obj.games)) throw broken('games')
  for (const k of ['day', 'season', 'seed'] as const) if (typeof obj[k] !== 'number') throw broken(k)
  if (!['regular', 'playoffs', 'offseason'].includes(obj.phase as string)) throw broken('phase')
  const l = obj as unknown as League
  if (!isObj(l.teams[l.userTeamId])) throw new SaveImportError('This save’s team can’t be found, so it can’t be loaded.')
  for (const p of Object.values(l.players))
    if (!isObj(p) || !isObj(p.ratings) || typeof p.faceSeed !== 'number') throw broken('player data')
  for (const t of Object.values(l.teams)) {
    const r = t?.rotation
    if (!r || ![r.starters, r.bench, r.inactive].every(Array.isArray)) throw broken('rotations')
    if ([...r.starters, ...r.bench, ...r.inactive].some((id) => !l.players[id])) throw broken('rotations')
    if (!isObj(l.coaches[t.coachId])) throw broken('coaches')
  }
  for (const g of l.games) if (!isObj(g) || !l.teams[g.homeId] || !l.teams[g.awayId]) throw broken('schedule')
  return reslotAiRotations(l)
}

/**
 * Post-load fix-ups (idempotent): CPU depth charts are position-slotted (older saves sorted starters by OVR),
 * and a pre-GM-layer save that already finished its season gets its offseason started.
 */
function reslotAiRotations(l: League): League {
  refreshAiRotations(l)
  if (l.phase === 'offseason' && !l.offseason) startOffseason(l, new Rng(l.rng))
  return l
}
