import { Link } from 'react-router-dom'
import { BADGE_IDS, BADGES, GROUP_NAME, TIER_COLOR, TIER_NAME, type BadgeGroup, type BadgeTier } from '../../engine/badges/catalog'
import { MAX_BADGES, badgeBudget, tierCost } from '../../engine/badges/budget'
import { BadgeChip } from '../components/BadgeChip'

const GROUPS: BadgeGroup[] = ['finishing', 'shooting', 'playmaking', 'defense']
const TIERS: BadgeTier[] = [1, 2, 3, 4]

/** Every badge: what it does in games, what results earn it, and the tiers. */
export function BadgeCatalog() {
  return (
    <div className="stack">
      <section className="panel stack">
        <h1 className="title">Badges</h1>
        <p className="muted" style={{ margin: 0 }}>
          Badges are earned from results: how well a player does something per minute or per attempt, never how much he plays.
          Minutes only decide how sure the read is, so the higher tiers need more games behind them. Checks run every 10 days
          in the season (strict) and fully after the season. Badges never go down.
        </p>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          {TIERS.map((t) => (
            <span key={t} className="cat-pill">
              <span style={{ color: TIER_COLOR[t], fontWeight: 700 }}>{TIER_NAME[t]}</span>
              <span className="muted">{tierCost(t)} pt{tierCost(t) > 1 ? 's' : ''} · {tierCost(t)}× effect</span>
            </span>
          ))}
        </div>
        <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
          Badge points grow with overall (60 OVR {badgeBudget(60)}, 70 {badgeBudget(70)}, 80 {badgeBudget(80)}, 90 {badgeBudget(90)}, 99 {badgeBudget(99)}); at most {MAX_BADGES} badges.
          Draft prospects show their college reputation. <Link className="link" to="/">Back home</Link>
        </p>
      </section>
      {GROUPS.map((g) => (
        <section key={g} className="panel stack">
          <h2>{GROUP_NAME[g]}</h2>
          <div className="badge-cat">
            {BADGE_IDS.filter((id) => BADGES[id].group === g).map((id) => (
              <div key={id} className="badge-cat-row">
                <BadgeChip id={id} tier={3} named />
                <span className="muted">{BADGES[id].what}</span>
                <span className="badge-earn"><strong>Earned by:</strong> {BADGES[id].earn}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
