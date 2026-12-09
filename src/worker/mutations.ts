import { answerEvent, skipEvent } from '../engine/events/engine'
import type { EventFrequency } from '../engine/events/state'
import type { League } from '../engine/types'
import type { GmMutation } from './gmOps'
import { diffMove, snapshotMove, type LeaguePatch } from './patch'

/**
 * Small moves the worker runs on the league it already keeps, so the app never copies the league to make them: the
 * answer comes back as a patch (a few players and small keys) and the app rebuilds the league from it.
 */
export type EventMutation =
  | { op: 'answerEvent'; choice: number }
  | { op: 'skipEvent' }
  | { op: 'setEventFrequency'; frequency: EventFrequency }
  | { op: 'toggleFavorite'; playerId: string }

/** Pop-ups and favourites are `EventMutation`s; everything else the GM does is a `GmMutation` (`gmOps.ts`). */
export type Mutation = EventMutation | GmMutation

/** Applies `m` to `l` in place; `result` is what the move returns (the event outcome for an answer). */
export function runMutation(l: League, m: EventMutation): { patch: LeaguePatch; result: unknown } {
  const before = snapshotMove(l)
  let result: unknown = null
  switch (m.op) {
    case 'answerEvent': result = answerEvent(l, m.choice); break
    case 'skipEvent': result = skipEvent(l); break
    case 'setEventFrequency': l.events.frequency = m.frequency; break
    case 'toggleFavorite': {
      const fav = new Set(l.favoritePlayerIds)
      if (!fav.delete(m.playerId)) fav.add(m.playerId)
      l.favoritePlayerIds = [...fav]
      break
    }
  }
  return { patch: diffMove(before, l), result }
}
