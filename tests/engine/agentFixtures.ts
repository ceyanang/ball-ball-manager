import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { Rng } from '../../src/engine/rng'
import type { League, Player } from '../../src/engine/types'

const t = BUILD_TEMPLATES[0]
/** An active MyCareer league (draft done), deterministic for the seed. */
export function active(seed = 14): League {
  const l = createCareerLeague({ seed, name: 'C', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
  pickPrompts(l).forEach((p, i) => answerDraftPrompt(l, p.id, i % p.choices.length))
  resolveCareerDraft(l, new Rng(l.rng))
  return l
}
export const me = (l: League): Player => l.players[l.career!.playerId]
