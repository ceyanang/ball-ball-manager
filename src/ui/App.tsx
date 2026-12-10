import { lazy, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { lastOpenedSave, listSaves } from '../save/db'
const FaceGallery = lazy(() => import('./FaceGallery').then((m) => ({ default: m.FaceGallery })))
import { Shell } from './layout/Shell'
const BoxScore = lazy(() => import('./screens/BoxScore').then((m) => ({ default: m.BoxScore })))
import { Home } from './screens/Home'
const Leaders = lazy(() => import('./screens/Leaders').then((m) => ({ default: m.Leaders })))
const Ladders = lazy(() => import('./screens/Ladders').then((m) => ({ default: m.Ladders })))
const Playoffs = lazy(() => import('./screens/Playoffs').then((m) => ({ default: m.Playoffs })))
const Schedule = lazy(() => import('./screens/Schedule').then((m) => ({ default: m.Schedule })))
const Standings = lazy(() => import('./screens/Standings').then((m) => ({ default: m.Standings })))
const MyTeam = lazy(() => import('./screens/MyTeam').then((m) => ({ default: m.MyTeam })))
const Roster = lazy(() => import('./screens/Roster').then((m) => ({ default: m.Roster })))
const PlayerPage = lazy(() => import('./screens/PlayerPage').then((m) => ({ default: m.PlayerPage })))
const BadgeCatalog = lazy(() => import('./screens/BadgeCatalog').then((m) => ({ default: m.BadgeCatalog })))
const TeamPage = lazy(() => import('./screens/TeamPage').then((m) => ({ default: m.TeamPage })))
const TeamsBrowser = lazy(() => import('./screens/TeamsBrowser').then((m) => ({ default: m.TeamsBrowser })))
const NewLeague = lazy(() => import('./screens/NewLeague').then((m) => ({ default: m.NewLeague })))
const Saves = lazy(() => import('./screens/Saves').then((m) => ({ default: m.Saves })))
const FrontOffice = lazy(() => import('./screens/FrontOffice').then((m) => ({ default: m.FrontOffice })))
const Trade = lazy(() => import('./screens/Trade').then((m) => ({ default: m.Trade })))
const TradeFinder = lazy(() => import('./screens/TradeFinder').then((m) => ({ default: m.TradeFinder })))
const FreeAgents = lazy(() => import('./screens/FreeAgents').then((m) => ({ default: m.FreeAgents })))
const Draft = lazy(() => import('./screens/Draft').then((m) => ({ default: m.Draft })))
const Offseason = lazy(() => import('./screens/Offseason').then((m) => ({ default: m.Offseason })))
const Inbox = lazy(() => import('./screens/Inbox').then((m) => ({ default: m.Inbox })))
const Highlights = lazy(() => import('./screens/Highlights').then((m) => ({ default: m.Highlights })))
const AllStar = lazy(() => import('./screens/AllStar').then((m) => ({ default: m.AllStar })))
const Social = lazy(() => import('./screens/Social').then((m) => ({ default: m.Social })))
const History = lazy(() => import('./screens/History').then((m) => ({ default: m.History })))
const EventLog = lazy(() => import('./screens/EventLog').then((m) => ({ default: m.EventLog })))
const Builder = lazy(() => import('./screens/career/Builder').then((m) => ({ default: m.Builder })))
const Ending = lazy(() => import('./screens/career/Ending').then((m) => ({ default: m.Ending })))
import { RetirementPrompt } from './screens/career/RetirementPrompt'
import { ContractChoice } from './screens/career/ContractChoice'
import { AgentOffers } from './screens/career/AgentOffers'
import { Moment } from './screens/career/Moment'
const DraftNight = lazy(() => import('./screens/career/DraftNight').then((m) => ({ default: m.DraftNight })))
const Agent = lazy(() => import('./screens/career/Agent').then((m) => ({ default: m.Agent })))
const Development = lazy(() => import('./screens/career/Development').then((m) => ({ default: m.Development })))
import { isCareer } from '../engine/career/state'
import { CareerAlert } from './screens/career/CareerAlert'
import { EventModal } from './components/EventModal'
import { useStore } from './store'
import './theme.css'

function RequireLeague({ children }: { children: React.ReactNode }) {
  const league = useStore((s) => s.league)
  const loc = useLocation()
  if (!league) return <Navigate to="/new" replace state={{ from: loc.pathname }} />
  // MyCareer: until draft night is done there is no team to show, so every league screen leads back to it.
  if (league.career?.status === 'draftNight' && loc.pathname !== '/career/draft') return <Navigate to="/career/draft" replace />
  // A finished career opens on its epilogue (everything else stays viewable).
  if (league.career?.status === 'retired' && league.career.ending && loc.pathname === '/') return <Navigate to="/career/ending" replace />
  return <>{children}</>
}

/** MyCareer follows one player, so the GM-only screens aren't part of it. */
function GmOnly({ children }: { children: React.ReactNode }) {
  const league = useStore((s) => s.league)
  if (league && isCareer(league)) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  const load = useStore((s) => s.load)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    listSaves()
      .then(async (s) => {
        const last = lastOpenedSave()
        const pick = s.find((m) => m.id === last) ?? s[0]
        if (pick) await load(pick.id)
      })
      .finally(() => setReady(true))
  }, [load])
  if (!ready) return null
  const guarded = (el: React.ReactNode) => <RequireLeague>{el}</RequireLeague>
  const gm = (el: React.ReactNode) => <RequireLeague><GmOnly>{el}</GmOnly></RequireLeague>
  return (
    <HashRouter>
      <EventModal />
      <Moment />
      <CareerAlert />
      <ContractChoice />
      <AgentOffers />
      <RetirementPrompt />
      <Routes>
        <Route path="/dev/faces" element={<FaceGallery />} />
        <Route element={<Shell />}>
          <Route path="/" element={guarded(<Home />)} />
          <Route path="/new" element={<NewLeague />} />
          <Route path="/saves" element={<Saves />} />
          <Route path="/career/build" element={<Builder />} />
          <Route path="/career/draft" element={guarded(<DraftNight />)} />
          <Route path="/career/ending" element={guarded(<Ending />)} />
          <Route path="/career/dev" element={guarded(<Development />)} />
          <Route path="/career/agent" element={guarded(<Agent />)} />
          <Route path="/my-team" element={guarded(<MyTeam />)} />
          <Route path="/roster" element={guarded(<Roster />)} />
          <Route path="/team/:id" element={guarded(<TeamPage />)} />
          <Route path="/teams" element={guarded(<TeamsBrowser />)} />
          <Route path="/player/:id" element={guarded(<PlayerPage />)} />
          <Route path="/badges" element={<BadgeCatalog />} />
          <Route path="/schedule" element={guarded(<Schedule />)} />
          <Route path="/game/:id" element={guarded(<BoxScore />)} />
          <Route path="/standings" element={guarded(<Standings />)} />
          <Route path="/playoffs" element={guarded(<Playoffs />)} />
          <Route path="/leaders" element={guarded(<Leaders />)} />
          <Route path="/ladders" element={guarded(<Ladders />)} />
          <Route path="/office" element={gm(<FrontOffice />)} />
          <Route path="/trade" element={gm(<Trade />)} />
          <Route path="/trade-finder" element={gm(<TradeFinder />)} />
          <Route path="/free-agents" element={gm(<FreeAgents />)} />
          <Route path="/draft" element={gm(<Draft />)} />
          <Route path="/offseason" element={gm(<Offseason />)} />
          <Route path="/inbox" element={guarded(<Inbox />)} />
          <Route path="/highlights" element={guarded(<Highlights />)} />
          <Route path="/all-star" element={guarded(<AllStar />)} />
          <Route path="/social" element={guarded(<Social />)} />
          <Route path="/history" element={guarded(<History />)} />
          <Route path="/events" element={guarded(<EventLog />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
