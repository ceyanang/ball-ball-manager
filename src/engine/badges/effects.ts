import type { Player } from '../types'
import type { BadgeId } from './catalog'
import { tierCost } from './budget'
import { badgesOf } from './seed'

/**
 * What one Bronze of each badge does inside `simGame` (Silver 2×, Gold 4×, HoF 8×). Shot badges are make-probability
 * points in their own situation; "fraction" badges scale a chance or a fatigue cost (e.g. Slithery 0.05 = 5% fewer of
 * his drives blocked per Bronze). Nothing here ever touches stored ratings.
 */
export const UNIT: Record<BadgeId, number> = {
  // Finishing (make probability in the situation)
  acrobat: 0.0035, posterizer: 0.0035, riseUp: 0.0028, proTouch: 0.0028, giantSlayer: 0.0035, dreamShake: 0.0035, bully: 0.0035, masher: 0.0021,
  fearlessFinisher: 0.05, // fraction more and-ones on rim shots
  slithery: 0.05, // fraction fewer of his drives blocked
  // Shooting
  deadeye: 0.0042, catchShoot: 0.0035, agent3: 0.0042, midMaestro: 0.0028, spaceCreator: 0.0035, greenMachine: 0.0028, clutchShooter: 0.0042, blinders: 0.0028,
  volumeShooter: 0.1, // fraction off his jumper fatigue cost
  ftAce: 0.0042, // free-throw make probability
  // Playmaking
  dimer: 0.0042, // teammates' make chance, times his share of the passes and the chance the shot is assisted
  floorGeneral: 0.00105, // every teammate shot while he is on the floor
  postPlaymaker: 0.0014, // teammates' inside shots while he is on the floor
  ankleBreaker: 0.0035, // his drives, times the chance they are unassisted
  quickFirstStep: 0.0021, // his drives
  breakStarter: 0.0028, // the possession after his defensive rebound
  needleThreader: 0.05, // fraction fewer of his turnovers are steals
  unpluckable: 0.00175, // turnover chance as the handler
  handlesForDays: 0.1, // fraction off his handling fatigue cost
  // Defense (make probability taken off, or fractions)
  clamps: 0.0035, rimProtector: 0.0035, postLockdown: 0.0035, challenger: 0.0028,
  anchor: 0.0014, // every opponent rim shot while he is on the floor
  offBallPest: 0.0007, // every opponent shot while he is on the floor
  interceptor: 0.00105, // opponent turnover chance while he is on the floor
  pickPocket: 0.02, // steal share of the turnovers of the handler he guards
  boxoutBeast: 0.0028, // opponent offensive-rebound chance while he is on the floor
  reboundChaser: 0.025, // fraction more rebound weight (and a 0.00075 team rebound edge per Bronze)
  workHorse: 0.1, // fraction off his defensive fatigue cost
}

/** Per player: badge → its effect at his tier (`UNIT × tierCost`); absent badges are absent. */
export type BadgeFx = Partial<Record<BadgeId, number>>

/** The effect table for `ids`, read once per game (every reader goes through `badgesOf`). */
export function badgeEffects(players: Record<string, Player>, ids: string[]): Record<string, BadgeFx> {
  const out: Record<string, BadgeFx> = {}
  for (const id of ids) {
    const p = players[id]
    if (!p) continue
    const held = badgesOf(p).held
    const fx: BadgeFx = {}
    for (const b in held) {
      const t = held[b as BadgeId]
      if (t && UNIT[b as BadgeId] !== undefined) fx[b as BadgeId] = UNIT[b as BadgeId] * tierCost(t)
    }
    out[id] = fx
  }
  return out
}
