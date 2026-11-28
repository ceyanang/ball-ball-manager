import type { BoxLine } from '../types'

/** Tunables for the coach's per-game grade. */
export const IMPACT = {
  /** Scoring (efficiency-aware, as in game score) counts at this share... */
  scoring: 0.75,
  oreb: 1.0, dreb: 0.6, ast: 1.1, stl: 1.6, blk: 1.4, tov: -1.0, pf: -0.4,
  /** ...and +/- (the only box trace of on-ball defense) at this much per point, clamped per game. */
  pm: 0.15, pmCap: 20,
}

type ImpactLine = Pick<BoxLine, 'pts' | 'fgm' | 'fga' | 'fta' | 'ftm' | 'oreb' | 'dreb' | 'stl' | 'ast' | 'blk' | 'pf' | 'tov' | 'pm'>

/**
 * MyCareer impact: how the coach grades one game for trust and skill points. Unlike game score (where ~80% of the
 * night-to-night swing is scoring), defense, passing and rebounding weigh about as much as points, so a stopper, a
 * playmaker or a glass cleaner can win the coach over too. Same scale and spread as game score, so the trust and SP
 * tunables still fit. Pass `games` for a summed stat line so the +/- clamp applies per game.
 */
export function impactScore(b: ImpactLine, games = 1): number {
  const scoring = b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm)
  const cap = IMPACT.pmCap * Math.max(1, games)
  return IMPACT.scoring * scoring + IMPACT.oreb * b.oreb + IMPACT.dreb * b.dreb + IMPACT.ast * b.ast + IMPACT.stl * b.stl
    + IMPACT.blk * b.blk + IMPACT.tov * b.tov + IMPACT.pf * b.pf + IMPACT.pm * Math.max(-cap, Math.min(cap, b.pm))
}
