import type { BadgeTally } from '../engine/badges/tally'
import type { Game, League, Player, StatLine } from '../engine/types'

/**
 * What the worker sends back instead of the whole league when only a little of it changed. The app already holds the
 * league the worker started from, so `applyPatch(thatLeague, patch)` rebuilds exactly the league the worker ended
 * with, sharing every untouched game / stat line / tally with it.
 *
 * Three keys dominate the save (every game ever played with its box score, every stat line, every badge tally) and a
 * day of play changes only a handful of their entries, so those are sent entry by entry. The rest travels whole.
 */
export interface LeaguePatch {
  /** Top-level keys that are replaced as a whole. */
  set?: Partial<League>
  /** Players that changed (merged into `players`). */
  players?: Record<string, Player>
  /** `length`: the new game count; `changed`: games at an index that are new or got a result. */
  games?: { length: number; changed: [number, Game][] }
  statLines?: Record<string, StatLine>
  badgeTally?: Record<string, BadgeTally>
  /** Logs that only grew: the first `from` items are the ones the app has, `items` follow. */
  tails?: Partial<Record<TailKey, { from: number; items: unknown[] }>>
}

/** Arrays the engine only appends to (in a sim step): sent as the new tail. */
const TAILS = ['progress', 'transactions', 'news', 'social'] as const
type TailKey = (typeof TAILS)[number]

/** The keys a sim patch sends entry by entry (everything else is sent whole). */
const HEAVY = ['games', 'statLines', 'badgeTally'] as const

export function applyPatch(base: League, p: LeaguePatch): League {
  const next: League = { ...base, ...p.set }
  if (p.players) next.players = { ...base.players, ...p.players }
  if (p.statLines) next.statLines = { ...base.statLines, ...p.statLines }
  if (p.badgeTally) next.badgeTally = { ...base.badgeTally, ...p.badgeTally }
  if (p.tails) for (const k of TAILS) { const t = p.tails[k]; if (t) (next as unknown as Record<string, unknown[]>)[k] = [...(base[k] as unknown[]).slice(0, t.from), ...t.items] }
  if (p.games) {
    const games = base.games.slice(0, p.games.length)
    for (const [i, g] of p.games.changed) games[i] = g
    next.games = games
  }
  return next
}

/** What a day of play can change, in a form cheap to compare: a game's identity and result, a line's games and minutes. */
export interface SimSnapshot {
  phase: League['phase']
  games: Game[]
  results: (Game['result'])[]
  statLines: Map<string, number>
  badgeTally: Map<string, number>
  /** Length and last item of each append-only log. */
  tails: Record<TailKey, { len: number; last: unknown }>
}

const statSig = (s: StatLine) => s.gp * 1e7 + s.min
const tallySig = (t: BadgeTally) => t.games * 1e7 + t.min * 2 + (t.compact ? 1 : 0)

export function snapshotSim(l: League): SimSnapshot {
  const statLines = new Map<string, number>()
  for (const k in l.statLines) statLines.set(k, statSig(l.statLines[k]))
  const badgeTally = new Map<string, number>()
  for (const k in l.badgeTally) badgeTally.set(k, tallySig(l.badgeTally[k]))
  const tails = Object.fromEntries(TAILS.map((k) => [k, { len: l[k].length, last: l[k][l[k].length - 1] }])) as SimSnapshot['tails']
  return { phase: l.phase, games: l.games.slice(), results: l.games.map((g) => g.result), statLines, badgeTally, tails }
}

/**
 * The patch that takes the league `before` was taken from to `l`, or null when the step did something a patch cannot
 * say (the offseason rewrites old games and tallies, entries disappeared): the caller then sends the league whole.
 */
export function diffSim(before: SimSnapshot, l: League): LeaguePatch | null {
  if (before.phase === 'offseason' || l.phase === 'offseason' || l.games.length < before.games.length) return null
  const changed: [number, Game][] = []
  for (let i = 0; i < l.games.length; i++) {
    const g = l.games[i]
    if (i >= before.games.length || g !== before.games[i] || g.result !== before.results[i]) changed.push([i, g])
  }
  const statLines: Record<string, StatLine> = {}
  let seen = 0
  for (const k in l.statLines) {
    seen++
    const s = l.statLines[k]
    if (before.statLines.get(k) !== statSig(s)) statLines[k] = s
  }
  const badgeTally: Record<string, BadgeTally> = {}
  let seenT = 0
  for (const k in l.badgeTally) {
    seenT++
    const t = l.badgeTally[k]
    if (before.badgeTally.get(k) !== tallySig(t)) badgeTally[k] = t
  }
  if (seen < before.statLines.size || seenT < before.badgeTally.size) return null
  const set: Partial<League> = {}
  const tails: NonNullable<LeaguePatch['tails']> = {}
  const logs = new Set<string>(TAILS)
  for (const k of TAILS) {
    const arr = l[k] as unknown[], b = before.tails[k]
    if (arr.length >= b.len && (b.len === 0 || arr[b.len - 1] === b.last)) { if (arr.length > b.len) tails[k] = { from: b.len, items: arr.slice(b.len) } }
    else (set as Record<string, unknown>)[k] = arr
  }
  for (const k of Object.keys(l) as (keyof League)[]) if (!(HEAVY as readonly string[]).includes(k) && !logs.has(k)) (set as Record<string, unknown>)[k] = l[k]
  return { set, games: { length: l.games.length, changed }, statLines, badgeTally, tails }
}

/**
 * Small moves (answering a pop-up, a favourite star) touch few players and a few small keys. Keys listed in
 * `UNTOUCHED` are never changed by one (a test checks this against the whole event catalog); the rest are compared.
 */
const UNTOUCHED = new Set<string>([...HEAVY, 'players', 'progress', 'transactions', 'records', 'allStars', 'careerHighs', 'awards', 'history', 'hof', 'retiredJerseys', 'picks', 'draft', 'draftRights', 'pastCareers', 'badgeEvents', 'playoffs'])

export interface MoveSnapshot { keys: Map<string, string>; players: Map<string, string> }

export function snapshotMove(l: League): MoveSnapshot {
  const keys = new Map<string, string>()
  for (const k of Object.keys(l)) if (!UNTOUCHED.has(k)) keys.set(k, JSON.stringify((l as unknown as Record<string, unknown>)[k]) ?? '')
  const players = new Map<string, string>()
  for (const id in l.players) players.set(id, JSON.stringify(l.players[id]))
  return { keys, players }
}

export function diffMove(before: MoveSnapshot, l: League): LeaguePatch {
  const set: Record<string, unknown> = {}
  for (const k of Object.keys(l)) {
    if (UNTOUCHED.has(k)) continue
    const v = (l as unknown as Record<string, unknown>)[k]
    if (before.keys.get(k) !== (JSON.stringify(v) ?? '')) set[k] = v
  }
  const players: Record<string, Player> = {}
  for (const id in l.players) if (before.players.get(id) !== JSON.stringify(l.players[id])) players[id] = l.players[id]
  const patch: LeaguePatch = { set: set as Partial<League> }
  if (Object.keys(players).length) patch.players = players
  return patch
}
