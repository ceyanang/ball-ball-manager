import { useState } from 'react'
import { badgeBudget, badgeCount, MAX_BADGES, pointsUsed } from '../../../engine/badges/budget'
import { BADGE_IDS, BADGES, GROUP_NAME, TIER_NAME, type BadgeGroup, type BadgeId, type BadgeTier } from '../../../engine/badges/catalog'
import { badgesOf } from '../../../engine/badges/seed'
import { badgeLabel, badgeOffer, badgeTierPrice } from '../../../engine/career/badgeStore'
import { ovrOf } from '../../../engine/career/careerOvr'
import { BadgeChip } from '../../components/BadgeChip'
import { useStore } from '../../store'

const GROUPS = Object.keys(GROUP_NAME) as BadgeGroup[]

/** MyCareer: buy badges with SP, one tier at a time (he still earns them from his results too). */
export function BadgeStore() {
  const league = useStore((s) => s.league)!
  const busy = useStore((s) => s.busy)
  const move = useStore((s) => s.move)
  const [last, setLast] = useState<string | null>(null)
  const c = league.career!
  const p = league.players[c.playerId]
  const b = badgesOf(p)
  const budget = badgeBudget(ovrOf(p))
  const used = pointsUsed(b)

  const buy = (id: (typeof BADGE_IDS)[number]) => {
    void move<{ id: BadgeId; tier: BadgeTier; price: number }>({ op: 'careerBuyBadge', id }, { career: true, notice: () => null }).then((r) => {
      if (r.ok && r.data) setLast(`${badgeLabel(r.data.id, r.data.tier)} for ${r.data.price} SP`)
    })
  }

  return (
    <div className="stack">
      <div className="panel stack" style={{ gap: '0.3rem' }}>
        <div className="row" style={{ gap: '1rem', flexWrap: 'wrap' }}>
          <span>Badge points <b className="num">{used}/{budget}</b></span>
          <span>Badges <b className="num">{badgeCount(b)}/{MAX_BADGES}</b></span>
        </div>
        <div className="muted dev-blurb">
          Prices: {([1, 2, 3, 4] as const).map((t) => `${TIER_NAME[t]} ${badgeTierPrice(t)}`).join(' · ')} SP. An upgrade pays only the difference.
          Bought badges use your badge points (Bronze 1, Silver 2, Gold 4, HoF 8), which grow with your OVR. You still earn badges from your results.
        </div>
      </div>

      {last && <div className="panel dev-result" role="status"><b>Bought</b> <span>{last}</span></div>}

      {GROUPS.map((g) => (
        <div key={g} className="panel stack" style={{ gap: '0.5rem' }}>
          <b>{GROUP_NAME[g]}</b>
          <ul className="bstore-list">
            {BADGE_IDS.filter((id) => BADGES[id].group === g).map((id) => {
              const o = badgeOffer(league, id)
              const held = b.held[id]
              return (
                <li key={id} className="bstore-row">
                  <span className={held ? '' : 'bstore-unowned'}>
                    <BadgeChip id={id} tier={held ?? 1} named />
                  </span>
                  <span className="muted dev-blurb">{held ? `${TIER_NAME[held]} · ` : ''}{BADGES[id].what}</span>
                  {o.to ? (
                    <button className={`btn dev-tier${o.ok ? ' btn-primary' : ''}`} disabled={busy || !o.ok} title={o.ok ? `Buy ${badgeLabel(id, o.to)}` : o.reason} onClick={() => buy(id)}>
                      <b>{o.from ? 'Upgrade' : 'Buy'} {TIER_NAME[o.to]}</b> <span className="dev-cost">{o.price} SP</span>
                    </button>
                  ) : <span className="muted bstore-max">Maxed</span>}
                  {!o.ok && o.to && <span className="muted bstore-why">{o.reason}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}
