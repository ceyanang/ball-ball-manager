import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PERSONAS } from '../../engine/stories/social'
import { fanOf, teamFan } from '../../engine/stories/sentiment'
import { PostCard } from '../components/Stories'
import { Face } from '../face/Face'
import { useStore } from '../store'
import { fullName } from '../util'

const PAGE = 25
const TABS = ['For you', 'My team', 'Players', 'Fan pulse'] as const

export function Social() {
  const league = useStore((s) => s.league)!
  const [tab, setTab] = useState<(typeof TABS)[number]>('For you')
  const [shown, setShown] = useState(PAGE)
  const me = league.userTeamId
  const posts = [...league.social].reverse().filter((p) =>
    tab === 'My team' ? p.teamIds.includes(me) || (p.author.kind === 'fan' && p.author.teamId === me) || (p.author.kind === 'player' && league.players[p.author.playerId]?.teamId === me)
    : tab === 'Players' ? p.author.kind === 'player' : true).slice(0, 150)
  const visible = posts.slice(0, shown)
  const mood = teamFan(league, me)
  const { hot, cold } = useMemo(() => {
    const pulse = Object.values(league.players).filter((p) => p.teamId && !p.retired).map((p) => ({ p, v: fanOf(league, p.id) }))
    return {
      hot: pulse.filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 5).map((x) => x.p),
      cold: pulse.filter((x) => x.v < 0).sort((a, b) => a.v - b.v).slice(0, 3).map((x) => x.p),
    }
  }, [league])

  const sideCards = (
    <>
      <section className="panel stack" style={{ gap: '0.5rem' }}>
        <h3>Fan pulse: <Link className="link" to={`/team/${me}`}>{league.teams[me].name}</Link></h3>
        <div className="pulse-bar" aria-label={`Fan mood ${mood}`}><span style={{ left: `${(mood + 100) / 2}%` }} /></div>
        <div className="muted">{mood > 40 ? 'The city is buzzing 🔥' : mood > 10 ? 'Fans are feeling good 🙂' : mood > -10 ? 'Fans are waiting to see 😐' : mood > -40 ? 'Grumbling in the stands 😒' : 'Full meltdown mode 💀'}</div>
      </section>
      <section className="panel stack" style={{ gap: '0.45rem' }}>
        <h3>🔥 Fan favourites</h3>
        {hot.length === 0 && <span className="muted">No standouts yet.</span>}
        {hot.map((p) => (
          <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
            <span><Link className="link" to={`/player/${p.id}`}>{fullName(p)}</Link> <Link className="link muted" to={`/team/${p.teamId}`}>{league.teams[p.teamId!].abbrev}</Link></span>
            <span className="delta-up">+{fanOf(league, p.id)}</span>
          </div>
        ))}
        {cold.length > 0 && <h3>🥶 Getting roasted</h3>}
        {cold.map((p) => (
          <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
            <span><Link className="link" to={`/player/${p.id}`}>{fullName(p)}</Link> <Link className="link muted" to={`/team/${p.teamId}`}>{league.teams[p.teamId!].abbrev}</Link></span>
            <span className="delta-down">{fanOf(league, p.id)}</span>
          </div>
        ))}
      </section>
      <section className="panel stack" style={{ gap: '0.5rem' }}>
        <h3>Who to follow</h3>
        {Object.entries(PERSONAS).map(([id, per]) => (
          <div key={id} className="row" style={{ gap: '0.5rem' }}>
            <Face seed={per.seed} age={34} colors={{ primary: '#1c2030', secondary: '#f5b400' }} size={30} />
            <div style={{ lineHeight: 1.15 }}><strong>{per.name}</strong><div className="muted" style={{ fontSize: '0.8rem' }}>@{per.handle} · {per.bio}</div></div>
          </div>
        ))}
      </section>
    </>
  )

  return (
    <div className="social-layout">
      <div className="stack">
        <h1>Hoopr</h1>
        <div className="chips" role="tablist">
          {TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={`chip${t === tab ? ' on' : ''}${t === 'Fan pulse' ? ' m-pulse-tab' : ''}`} onClick={() => { setTab(t); setShown(PAGE) }}>{t}</button>)}
        </div>
        {tab === 'Fan pulse' ? (
          <div className="stack">{sideCards}</div>
        ) : (
          <div className="feed">
            {posts.length ? visible.map((p) => <PostCard key={p.id} league={league} post={p} />) : <p className="muted" style={{ padding: '1rem' }}>The timeline is quiet. Sim a day.</p>}
            {posts.length > visible.length && <button className="btn" style={{ margin: '0.75rem auto' }} onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
          </div>
        )}
      </div>
      <aside className="stack social-side">
        {sideCards}
      </aside>
    </div>
  )
}
