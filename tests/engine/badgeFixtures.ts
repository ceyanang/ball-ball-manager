import { createLeague } from '../../src/engine/league/create'
import { statKey } from '../../src/engine/stats/stats'
import { emptyTally, tallyKey, type BadgeTally } from '../../src/engine/badges/tally'
import type { League, Player, Position, StatLine } from '../../src/engine/types'

/** A league whose season evidence is written by hand: `add` puts one synthetic player in with his tally + stat line. */
export function synthLeague(): { l: League; add: (o: SynthOpts) => Player } {
  const l = createLeague({ seed: 2, userTeamIndex: 0, name: 'S' })
  l.badgeTally = {}
  l.statLines = {}
  const base = Object.values(l.players)[0]
  let n = 0
  const add = (o: SynthOpts): Player => {
    const id = o.id ?? `syn${n++}`
    const p: Player = { ...base, id, pos: o.pos ?? 'SG', playStyle: o.style ?? 'allAround', teamId: 't_x', careerBuild: undefined }
    l.players[id] = p
    const t: BadgeTally = emptyTally(l.season, false, id)
    t.games = o.games ?? 40
    t.min = (o.mpg ?? 30) * t.games
    o.tally?.(t)
    l.badgeTally[tallyKey(l.season, false, id)] = t
    const s: StatLine = {
      playerId: id, teamId: 't_x', season: l.season, playoffs: false, gp: t.games, gs: 0, min: t.min, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0,
      blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0, ...o.line,
    }
    l.statLines[statKey(l.season, false, id, 't_x')] = s
    return p
  }
  return { l, add }
}
export interface SynthOpts {
  id?: string; pos?: Position; style?: Player['playStyle']; games?: number; mpg?: number
  tally?: (t: BadgeTally) => void; line?: Partial<StatLine>
}

/** Fill a three-point record: attempts, make rate, an 80% assisted share, half tightly contested, per-game spread `sd`. */
export function threes(t: BadgeTally, fga: number, pct: number, sd = 1.2): void {
  const z = t.zone.three
  z.fga = fga; z.fgm = Math.round(fga * pct)
  z.astA = fga * 0.8; z.astM = Math.round(z.fgm * 0.8)
  z.tightA = Math.round(fga * 0.5); z.tightM = Math.round(z.tightA * pct * 0.97)
  const mean = z.fgm / t.games
  t.sq.tpm = z.fgm; t.sq.tpmSq = t.games * (mean * mean + sd * sd)
  t.sq.jm = z.fgm; t.sq.jmSq = t.sq.tpmSq
}
