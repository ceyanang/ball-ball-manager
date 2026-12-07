import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { answerRetirement } from '../../src/engine/career/retirement'
import { Rng } from '../../src/engine/rng'
import { simUntil } from '../../src/engine/season/advance'
import type { League } from '../../src/engine/types'

const t = BUILD_TEMPLATES[1]
export const NEW_BUILD = { max: BUILD_TEMPLATES[3].max, pos: BUILD_TEMPLATES[3].pos, first: 'Next', last: 'Gen', heightIn: 78 }

/** A career that was drafted, quit mid-season, and (if `toOffseason`) watched the league reach the offseason. */
export function retiredCareer(seed = 11, toOffseason = true): League {
  const l = createCareerLeague({ seed, name: 'R', build: { max: t.max, pos: t.pos, first: 'Old', last: 'Timer', heightIn: 77 } })
  pickPrompts(l).forEach((p) => answerDraftPrompt(l, p.id, 0))
  resolveCareerDraft(l, new Rng(l.rng))
  const mid = simUntil(l, 'deadline')
  answerRetirement(mid, 'force')
  return toOffseason ? simUntil(mid, 'playoffsEnd') : mid
}

