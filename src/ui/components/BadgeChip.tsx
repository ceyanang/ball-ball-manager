import { BADGES, TIER_COLOR, TIER_NAME, type BadgeId, type BadgeTier } from '../../engine/badges/catalog'
import { badgesOf } from '../../engine/badges/seed'
import type { Player } from '../../engine/types'
import { topBadges } from '../badgeView'

/** One badge: its emoji in a tier-coloured ring, optionally with the name. */
export function BadgeChip({ id, tier, named, isNew, title }: { id: BadgeId; tier: BadgeTier; named?: boolean; isNew?: boolean; title?: string }) {
  const b = BADGES[id]
  const label = `${TIER_NAME[tier]} ${b.name}`
  return (
    <span className={`badge-chip tier-${tier}${named ? ' named' : ''}`} style={{ ['--tier' as string]: TIER_COLOR[tier] }} title={title ?? `${label}: ${b.what}`} aria-label={label}>
      <span className="badge-ico" aria-hidden="true">{b.emoji}</span>
      {named && <span className="badge-name">{b.name}</span>}
      {isNew && <span className="badge-new">NEW</span>}
    </span>
  )
}

/** A player's top badges (highest tier first) as small chips for list rows. */
export function BadgeRow({ p, n = 3 }: { p: Player; n?: number }) {
  const top = topBadges(badgesOf(p), n)
  if (!top.length) return null
  return <span className="badge-row">{top.map((b) => <BadgeChip key={b.id} id={b.id} tier={b.tier} />)}</span>
}
