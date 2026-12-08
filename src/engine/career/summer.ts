import type { League, Transaction } from '../types'

/**
 * MyCareer summer recap: who left his team, who joined, who re-signed. The rosters are snapshotted once the season
 * is over (`snapshotSummer`, after retirements) together with the transaction count, and `teamSummer` diffs them
 * against today, explaining each move from the transactions logged since. Read-only past the snapshot.
 */

export type SummerKind = 'retired' | 'traded' | 'released' | 'walked' | 'drafted' | 'acquired' | 'signed' | 'claimed' | 'resigned'
export interface SummerMove { playerId: string; kind: SummerKind; text: string }
export interface TeamSummer {
  teamId: string
  left: SummerMove[]; joined: SummerMove[]; resigned: SummerMove[]
  /** His own move this summer, if he changed teams (or is unsigned). */
  you: string | null
}

/** Takes the summer snapshot once per offseason (no-op if this season's is already taken). */
export function snapshotSummer(l: League): void {
  const c = l.career
  if (!c || l.phase !== 'offseason') return
  if (c.summer?.season === l.season) return
  const teams: Record<string, string> = {}
  for (const p of Object.values(l.players)) if (p.teamId && !p.retired) teams[p.id] = p.teamId
  c.summer = { season: l.season, teams, tx: l.transactions.length }
}

const tn = (l: League, id: string | null | undefined) => (id && l.teams[id] ? `${l.teams[id].city} ${l.teams[id].name}` : 'free agency')

/** The latest transaction since the snapshot that names this player (optionally of these types). */
function lastTx(txs: Transaction[], playerId: string, types?: Transaction['type'][]): Transaction | undefined {
  for (let i = txs.length - 1; i >= 0; i--) {
    const t = txs[i]
    if (t.playerIds.includes(playerId) && (!types || types.includes(t.type))) return t
  }
  return undefined
}

/** This summer's changes for a team (his team by default). Null outside a career offseason or with no snapshot. */
export function teamSummer(l: League, teamId?: string | null): TeamSummer | null {
  const c = l.career
  const s = c?.summer
  if (!c || !s || s.season !== l.season || l.phase !== 'offseason') return null
  const me = l.players[c.playerId]
  const tid = teamId ?? me?.teamId ?? s.teams[c.playerId] ?? null
  if (!tid || !l.teams[tid]) return null
  const txs = l.transactions.slice(s.tx)
  const left: SummerMove[] = [], joined: SummerMove[] = [], resigned: SummerMove[] = []

  for (const r of l.offseason?.report.retired ?? []) {
    if (r.teamId === tid && r.playerId !== c.playerId) left.push({ playerId: r.playerId, kind: 'retired', text: `Retired at ${r.age}` })
  }
  for (const [pid, was] of Object.entries(s.teams)) {
    if (was !== tid || pid === c.playerId) continue
    const p = l.players[pid]
    if (!p || p.teamId === tid) continue
    if (p.retired) { left.push({ playerId: pid, kind: 'retired', text: 'Retired' }); continue }
    const t = lastTx(txs, pid, ['trade', 'release', 'claim'])
    if (t?.type === 'trade') left.push({ playerId: pid, kind: 'traded', text: `Traded to the ${tn(l, t.teamIds.find((x) => x !== tid))}` })
    else if (t?.type === 'release' || t?.type === 'claim') left.push({ playerId: pid, kind: 'released', text: p.teamId ? `Released · now with the ${tn(l, p.teamId)}` : 'Released' })
    else left.push({ playerId: pid, kind: 'walked', text: p.teamId ? `Left in free agency · signed with the ${tn(l, p.teamId)}` : 'Contract ended · unsigned free agent' })
  }
  for (const p of Object.values(l.players)) {
    if (p.teamId !== tid || p.id === c.playerId || p.retired) continue
    if (s.teams[p.id] === tid) {
      if (lastTx(txs, p.id, ['resign'])) {
        const k = p.contract
        resigned.push({ playerId: p.id, kind: 'resigned', text: k ? `Re-signed · ${k.expires - l.season} yr${k.expires - l.season === 1 ? '' : 's'}` : 'Re-signed' })
      }
      continue
    }
    const t = lastTx(txs, p.id, ['draft', 'trade', 'sign', 'claim'])
    const drafted = lastTx(txs, p.id, ['draft'])
    if (drafted && p.draft) joined.push({ playerId: p.id, kind: 'drafted', text: `Drafted #${p.draft.pick} · signed his rookie deal` })
    else if (t?.type === 'trade') joined.push({ playerId: p.id, kind: 'acquired', text: `Traded in from the ${tn(l, t.teamIds.find((x) => x !== tid) ?? s.teams[p.id])}` })
    else if (t?.type === 'claim') joined.push({ playerId: p.id, kind: 'claimed', text: 'Claimed off waivers' })
    else joined.push({ playerId: p.id, kind: 'signed', text: s.teams[p.id] ? `Signed in free agency · from the ${tn(l, s.teams[p.id])}` : 'Signed in free agency' })
  }

  const before = s.teams[c.playerId] ?? null
  const now = me?.teamId ?? null
  const you = before === now ? null : now ? `You moved from the ${tn(l, before)} to the ${tn(l, now)}.` : 'You are unsigned — a free agent.'
  const order: Record<SummerKind, number> = { drafted: 0, acquired: 1, signed: 2, claimed: 3, traded: 0, walked: 1, released: 2, retired: 3, resigned: 0 }
  const byKind = (a: SummerMove, b: SummerMove) => order[a.kind] - order[b.kind]
  return { teamId: tid, left: left.sort(byKind), joined: joined.sort(byKind), resigned, you }
}
