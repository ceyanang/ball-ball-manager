import type { BadgeId } from '../engine/badges/catalog'
import { enterPrime } from '../engine/career/prime'
import { playAllStarEvent } from '../engine/allstar/allstar'
import { buyBadge } from '../engine/career/badgeStore'
import { declareLoyal, declineTradeOffers, pickTradeOffer, requestTeammateTrade, requestTrade, retractLoyalty, setAvailable, setPreferred } from '../engine/career/agent'
import { acceptOffer } from '../engine/career/contracts'
import type { CareerBuildInput } from '../engine/career/create'
import { answerDraftPrompt, resolveCareerDraft } from '../engine/career/draftNight'
import { rebirthInLeague } from '../engine/career/rebirth'
import { renameCareerPlayer } from '../engine/career/rename'
import { answerRetirement } from '../engine/career/retirement'
import { buyTraining, type TrainingGroupId, type TrainingTier } from '../engine/career/training'
import { applyAutoMoves, planAuto, type AutoMove } from '../engine/gm/autosign'
import { GmError } from '../engine/gm/cap'
import { autoPick, draftUntilUser, makePick, releaseRights, signRights } from '../engine/gm/draft'
import { hireCoach } from '../engine/gm/offseason'
import { emergencyRebuild } from '../engine/gm/rebuild'
import { claimWaiver, offerFreeAgent, offerResign, releasePlayer } from '../engine/gm/roster'
import { proposeTrade, type Trade } from '../engine/gm/trade'
import { startTraining, stopTraining } from '../engine/gm/training'
import { Rng } from '../engine/rng'
import type { PlayEvent } from '../engine/sim/playlog'
import { respondToOffer } from '../engine/stories/inbox'
import type { AllStarKind, InboxItem, League, Rotation } from '../engine/types'
import { diffOp, rollbackOp, snapshotOp, type LeaguePatch } from './patch'

/**
 * The GM's moves, done by the worker on the league it keeps (see `mutations.ts`): each is the same engine call the app
 * used to make on a copy of the league, named and given plain arguments so it can travel to the worker. The answer is a
 * `GmReply` plus a patch of what the move changed.
 */
export type GmMutation =
  | { op: 'autoMoves'; moves: AutoMove[]; label: string }
  | { op: 'rebuild'; keep: string[]; fa: boolean }
  | { op: 'trade'; trade: Trade }
  | { op: 'claimWaiver'; teamId: string; playerId: string }
  | { op: 'offerFa'; teamId: string; playerId: string; salary: number; years: number }
  | { op: 'offerResign'; playerId: string; salary: number; years: number }
  | { op: 'hireCoach'; coachId: string }
  | { op: 'startTraining'; playerId: string }
  | { op: 'stopTraining'; playerId: string }
  | { op: 'release'; playerId: string }
  | { op: 'draftPick'; playerId: string }
  | { op: 'draftAuto'; pick: number }
  | { op: 'draftSim' }
  | { op: 'signRights'; playerId: string }
  | { op: 'releaseRights'; playerId: string }
  | { op: 'inboxMark'; id: string; patch: Partial<InboxItem> }
  | { op: 'inboxReadAll' }
  | { op: 'respondOffer'; id: string; accept: boolean }
  | { op: 'setRotation'; teamId: string; rotation: Rotation }
  | { op: 'playAllStar'; kind: AllStarKind; watch: boolean }
  | { op: 'careerChooseOffer'; index: number }
  | { op: 'careerRetire'; choice: 'accept' | 'refuse' | 'force' }
  | { op: 'careerRebirth'; build: Omit<CareerBuildInput, 'karmaOvr'> }
  | { op: 'careerRename'; first: string; last: string }
  | { op: 'careerAlertClear' }
  | { op: 'careerDraftAnswer'; promptId: string; choice: number }
  | { op: 'careerDraftResolve' }
  | { op: 'careerBuyBadge'; id: BadgeId }
  | { op: 'careerBuyTraining'; group: TrainingGroupId; tier: TrainingTier }
  | { op: 'careerEnterPrime' }
  | { op: 'careerDeclareLoyal' }
  | { op: 'careerRetractLoyalty' }
  | { op: 'careerSetAvailable'; on: boolean }
  | { op: 'careerRequestTrade'; shortlist?: string[] }
  | { op: 'careerRequestTeammateTrade'; targetId: string }
  | { op: 'careerPickTradeOffer'; index: number }
  | { op: 'careerDeclineTradeOffers' }
  | { op: 'careerSetPreferred'; teamIds: string[] }

/** What a move says back: a message for the notice line (when the engine words it) and whatever the caller needs to show. */
export interface GmReply { notice?: string; data?: unknown }

const GM_OPS: ReadonlySet<string> = new Set<GmMutation['op']>([
  'autoMoves', 'rebuild', 'trade', 'claimWaiver', 'offerFa', 'offerResign', 'hireCoach', 'startTraining', 'stopTraining', 'release',
  'draftPick', 'draftAuto', 'draftSim', 'signRights', 'releaseRights', 'inboxMark', 'inboxReadAll', 'respondOffer', 'setRotation',
  'playAllStar', 'careerChooseOffer', 'careerRetire', 'careerRebirth', 'careerRename', 'careerAlertClear', 'careerDraftAnswer',
  'careerDraftResolve', 'careerBuyBadge', 'careerBuyTraining', 'careerEnterPrime',
  'careerDeclareLoyal', 'careerRetractLoyalty', 'careerSetAvailable', 'careerRequestTrade', 'careerRequestTeammateTrade',
  'careerPickTradeOffer', 'careerDeclineTradeOffers', 'careerSetPreferred',
])
export const isGmMutation = (m: { op: string }): m is GmMutation => GM_OPS.has(m.op)

/** An engine refusal (text) becomes the notice line; null means it worked. */
const noticeOf = (refusal: string | null): GmReply => (refusal ? { notice: refusal } : {})

/** Runs `m` on `l` in place (the engine's own calls). Throws GmError when the move is refused. */
export function runGm(l: League, m: GmMutation): GmReply {
  const rng = () => new Rng(l.rng)
  switch (m.op) {
    case 'autoMoves': {
      const fails = applyAutoMoves(l, rng(), m.moves)
      return { notice: `🤖 ${m.label}: ${m.moves.length - fails.length} done${fails.length ? `. ${fails.join(' ')}` : '.'}` }
    }
    case 'rebuild': {
      const r = rng()
      const res = emergencyRebuild(l, m.keep)
      let auto: AutoMove[] = []
      // In free agency the front office refills the roster right away, rebuild-style.
      if (m.fa && res.length) {
        const plan = planAuto(l)
        applyAutoMoves(l, r, plan)
        const me = l.userTeamId
        auto = plan.filter((x) => l.players[x.playerId].teamId === me || l.faOffers.some((o) => o.playerId === x.playerId && o.teamId === me))
      }
      return { data: { res, auto } }
    }
    case 'trade': return { data: proposeTrade(l, m.trade) }
    case 'claimWaiver': claimWaiver(l, m.teamId, m.playerId); return {}
    case 'offerFa': return { data: offerFreeAgent(l, m.teamId, m.playerId, m.salary, m.years) }
    case 'offerResign': return { data: offerResign(l, rng(), m.playerId, m.salary, m.years) }
    case 'hireCoach': hireCoach(l, m.coachId); return {}
    case 'startTraining': return { notice: startTraining(l, m.playerId) }
    case 'stopTraining': return { notice: stopTraining(l, m.playerId) }
    case 'release': releasePlayer(l, m.playerId); return {}
    case 'draftPick': makePick(l, m.playerId); draftUntilUser(l); return {}
    case 'draftAuto': {
      autoPick(l)
      const s = l.draft!.order.find((x) => x.pick === m.pick)!
      draftUntilUser(l)
      return { data: { playerId: s.playerId } }
    }
    case 'draftSim': draftUntilUser(l); return {}
    case 'signRights': signRights(l, m.playerId); return {}
    case 'releaseRights': releaseRights(l, m.playerId); return {}
    case 'inboxMark': Object.assign(l.inbox.find((i) => i.id === m.id)!, m.patch); return {}
    case 'inboxReadAll': for (const i of l.inbox) i.read = true; return {}
    case 'respondOffer': return { notice: respondToOffer(l, m.id, m.accept) }
    case 'setRotation': l.teams[m.teamId] = { ...l.teams[m.teamId], rotation: m.rotation }; return {}
    case 'playAllStar': {
      const ev = l.allStars.find((e) => e.season === l.season && e.kind === m.kind && !e.result)
      if (!ev) return { data: null }
      const log: PlayEvent[] = []
      playAllStarEvent(l, ev, m.watch ? log : undefined)
      return { data: { log } }
    }
    case 'careerChooseOffer': {
      const offer = l.career?.offers?.[m.index]
      if (offer) acceptOffer(l, offer)
      return {}
    }
    case 'careerRetire': answerRetirement(l, m.choice); return {}
    case 'careerRebirth': rebirthInLeague(l, m.build); return {}
    case 'careerRename': return { notice: renameCareerPlayer(l, m.first, m.last) }
    case 'careerAlertClear': if (l.career) l.career.alert = null; return {}
    case 'careerDraftAnswer': answerDraftPrompt(l, m.promptId, m.choice); return {}
    case 'careerDraftResolve': resolveCareerDraft(l, rng()); return {}
    case 'careerBuyBadge': return { data: buyBadge(l, m.id) }
    case 'careerBuyTraining': return { data: buyTraining(l, m.group, m.tier) }
    case 'careerEnterPrime': return { data: enterPrime(l) }
    case 'careerDeclareLoyal': return noticeOf(declareLoyal(l))
    case 'careerRetractLoyalty': retractLoyalty(l); return {}
    case 'careerSetAvailable': return noticeOf(setAvailable(l, m.on))
    case 'careerRequestTrade': return noticeOf(requestTrade(l, m.shortlist))
    case 'careerRequestTeammateTrade': return noticeOf(requestTeammateTrade(l, m.targetId))
    case 'careerPickTradeOffer': return noticeOf(pickTradeOffer(l, m.index))
    case 'careerDeclineTradeOffers': declineTradeOffers(l); return {}
    case 'careerSetPreferred': if (l.career) setPreferred(l, m.teamIds); return {}
  }
}

export type GmResult =
  | { gmError: string }
  | { reply: GmReply; patch: LeaguePatch | null }

/**
 * Runs a move on `l` in place and says what it changed. A refused move (GmError) leaves `l` as it was: whatever it had
 * already touched is put back. Any other error is rolled back too, then thrown.
 * `patch` is null when the move changed something a patch cannot describe (the league then travels whole).
 */
export function runGmMutation(l: League, m: GmMutation): GmResult {
  const before = snapshotOp(l)
  try {
    const reply = runGm(l, m)
    return { reply, patch: diffOp(before, l) }
  } catch (e) {
    rollbackOp(before, l)
    if (e instanceof GmError) return { gmError: e.message }
    throw e
  }
}
