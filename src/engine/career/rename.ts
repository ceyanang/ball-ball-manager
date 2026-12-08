import { GmError } from '../gm/cap'
import type { League } from '../types'

export const NAME_MAX = { first: 16, last: 20 } as const

/** True while his one free name change is still unused. */
export function canRenameCareer(l: League): boolean {
  return !!l.career && l.career.status !== 'retired' && !l.career.renamed
}

/** Renames the MyCareer player — once per career. Old box scores, awards and history keep the name he had then. */
export function renameCareerPlayer(l: League, first: string, last: string): string {
  const c = l.career
  if (!c) throw new GmError('Only a MyCareer player can change his name.')
  if (c.renamed) throw new GmError('You already used your one name change.')
  if (c.status === 'retired') throw new GmError('Your career is over — the name stays.')
  const f = first.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX.first)
  const s = last.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX.last)
  if (!f || !s) throw new GmError('Both a first and a last name are needed.')
  const p = l.players[c.playerId]
  if (p.firstName === f && p.lastName === s) throw new GmError('That’s already your name.')
  p.firstName = f
  p.lastName = s
  c.renamed = true
  return `You’re now ${f} ${s}.`
}
