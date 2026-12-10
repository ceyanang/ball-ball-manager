import { describe, expect, it } from 'vitest'
import { BADGE_IDS } from '../../src/engine/badges/catalog'
import { BUILD_TEMPLATES } from '../../src/engine/career/build'
import { createCareerLeague } from '../../src/engine/career/create'
import { answerDraftPrompt, pickPrompts, resolveCareerDraft } from '../../src/engine/career/draftNight'
import { TRAINING_TIERS } from '../../src/engine/career/training'
import { GmError } from '../../src/engine/gm/cap'
import { currentSlot } from '../../src/engine/gm/draft'
import { advanceOffseason } from '../../src/engine/gm/offseason'
import { planAuto } from '../../src/engine/gm/autosign'
import { ping } from '../../src/engine/stories/inbox'
import { currentAsk, releasePlayer } from '../../src/engine/gm/roster'
import { createLeague } from '../../src/engine/league/create'
import { Rng } from '../../src/engine/rng'
import { simDays, simUntil } from '../../src/engine/season/advance'
import type { League } from '../../src/engine/types'
import { createHandler } from '../../src/worker/handler'
import { isGmMutation, runGm, runGmMutation, type GmMutation } from '../../src/worker/gmOps'
import { applyPatch } from '../../src/worker/patch'
import { NEW_BUILD, retiredCareer } from '../engine/rebirthFixture'

const json = (l: unknown) => JSON.stringify(l)

/** What each op did: how it ended, and how big its patch was. */
const seen = new Map<string, { ok: number; refused: number; patched: number; whole: number }>()

/**
 * Does `op` on a copy of `base` the plain way (the engine call itself) and through the worker's path (snapshot, run, patch);
 * the app's league rebuilt from the patch must be exactly the plain result, and a refused move must say the same words
 * and leave the worker's league as it was.
 */
function check(base: League, op: GmMutation): 'ok' | 'refused' {
  const direct = structuredClone(base)
  let directError: string | null = null
  let directReply: unknown
  try { directReply = runGm(direct, op) } catch (e) {
    if (!(e instanceof GmError)) throw e
    directError = e.message
  }
  const worker = structuredClone(base)
  const r = runGmMutation(worker, op)
  const row = seen.get(op.op) ?? { ok: 0, refused: 0, patched: 0, whole: 0 }
  seen.set(op.op, row)
  if (directError !== null) {
    expect('gmError' in r && r.gmError, op.op).toBe(directError)
    expect(worker, `${op.op} rolled back`).toEqual(base)
    row.refused++
    return 'refused'
  }
  if ('gmError' in r) throw new Error(`${op.op}: worker refused (${r.gmError}) what the engine allowed`)
  expect(r.reply, op.op).toEqual(directReply)
  expect(json(worker), `${op.op} on the worker`).toBe(json(direct))
  if (r.patch) {
    expect(json(applyPatch(base, structuredClone(r.patch))), `${op.op} by patch`).toBe(json(direct))
    row.patched++
  } else row.whole++
  row.ok++
  return 'ok'
}

const mid = () => simDays(createLeague({ seed: 21, userTeamIndex: 4, name: 'G' }), 25)
const mine = (l: League) => Object.values(l.players).filter((p) => p.teamId === l.userTeamId)

/** Moves the offseason on to `step`. */
function offseasonAt(step: string, seed = 8): League {
  let l = simUntil(createLeague({ seed, userTeamIndex: 6, name: 'O' }), 'playoffsEnd')
  const rng = new Rng(l.rng)
  for (let i = 0; i < 60 && l.offseason!.step !== step; i++) advanceOffseason(l, rng)
  expect(l.offseason!.step).toBe(step)
  l = structuredClone(l)
  return l
}

describe('GM moves on the worker equal the same moves done locally', () => {
  it('trades, releases, signings, waivers and training in season', () => {
    const l = mid()
    const me = l.userTeamId
    const myPlayers = mine(l)
    const other = Object.values(l.teams).find((t) => t.id !== me)!
    const theirs = Object.values(l.players).filter((p) => p.teamId === other.id)
    // A lopsided trade (the CPU says yes) and a fair-looking one (it may say no): both come back as a verdict.
    check(l, { op: 'trade', trade: { a: me, b: other.id, aGives: [{ kind: 'player', id: myPlayers[0].id }], bGives: [{ kind: 'player', id: theirs[theirs.length - 1].id }] } })
    check(l, { op: 'trade', trade: { a: me, b: other.id, aGives: [{ kind: 'player', id: myPlayers[myPlayers.length - 1].id }], bGives: [{ kind: 'player', id: theirs[0].id }] } })
    check(l, { op: 'trade', trade: { a: me, b: other.id, aGives: [{ kind: 'player', id: theirs[0].id }], bGives: [] } }) // not his to give
    check(l, { op: 'release', playerId: myPlayers[3].id })
    check(l, { op: 'release', playerId: 'nobody' })
    // A free agent: with a full roster the offer is refused; after a release there is a spot (he signs or turns it down).
    const free = Object.values(l.players).filter((p) => !p.teamId && !p.retired).sort((a, b) => b.pot - a.pot)
    expect(free.length).toBeGreaterThan(0)
    const room = structuredClone(l)
    releasePlayer(room, myPlayers[5].id)
    for (const p of free.slice(0, 3)) {
      check(l, { op: 'offerFa', teamId: me, playerId: p.id, salary: currentAsk(l, p), years: 1 })
      for (const f of [0.5, 1, 1.4]) check(room, { op: 'offerFa', teamId: me, playerId: p.id, salary: Math.round(currentAsk(room, p) * f), years: 2 })
    }
    check(l, { op: 'startTraining', playerId: myPlayers[1].id })
    const trained = structuredClone(l)
    runGm(trained, { op: 'startTraining', playerId: myPlayers[1].id })
    check(trained, { op: 'stopTraining', playerId: myPlayers[1].id })
    check(l, { op: 'stopTraining', playerId: myPlayers[1].id }) // not in training: refused or a no-op
    // A waived player can be claimed by another team's GM (here the user claims one an AI team let go).
    const w = structuredClone(l)
    const cut = Object.values(w.players).find((p) => p.teamId === other.id && p.contract)!
    releasePlayer(w, cut.id)
    check(w, { op: 'claimWaiver', teamId: me, playerId: cut.id })
    check(w, { op: 'claimWaiver', teamId: me, playerId: myPlayers[0].id })
    check(l, { op: 'hireCoach', coachId: Object.values(l.coaches).find((c) => !c.teamId)!.id }) // refused: not the offseason
  })

  it('rotation edits touch only the team', () => {
    const l = mid()
    const t = l.teams[l.userTeamId]
    const r = t.rotation
    const rotation = { ...r, starters: [r.bench[0], ...r.starters.slice(1)], bench: [r.starters[0], ...r.bench.slice(1)] }
    check(l, { op: 'setRotation', teamId: t.id, rotation })
    const w = structuredClone(l)
    const res = runGmMutation(w, { op: 'setRotation', teamId: t.id, rotation })
    expect(res).toHaveProperty('patch')
    if ('patch' in res) expect(Object.keys(res.patch!.set ?? {})).toEqual(['teams'])
  })

  it('inbox moves and pop-up free reads', () => {
    let l = mid()
    for (let i = 0; i < 12 && !l.inbox.some((x) => x.offer?.status === 'open'); i++) l = simDays(l, 7, { stopOnOffer: true })
    expect(l.inbox.length).toBeGreaterThan(0)
    const item = l.inbox[0]
    check(l, { op: 'inboxMark', id: item.id, patch: { read: true, starred: true } as never })
    check(l, { op: 'inboxReadAll' })
    // A CPU team's call (made by hand: the random one may not come in the weeks simmed).
    const other = Object.values(l.teams).find((t) => t.id !== l.userTeamId)!
    const called = structuredClone(l)
    const theirs = Object.values(called.players).filter((p) => p.teamId === other.id)
    ping(called, 'trade', 'offer:test', 'Offer', 'x', '/inbox', { teamId: other.id, theyGive: [{ kind: 'player', id: theirs[0].id }], youGive: [{ kind: 'player', id: mine(called)[0].id }], status: 'open' })
    const open = called.inbox.find((x) => x.offer?.status === 'open')!
    check(called, { op: 'respondOffer', id: open.id, accept: false })
    check(called, { op: 'respondOffer', id: open.id, accept: true })
    check(l, { op: 'respondOffer', id: 'missing', accept: true })
  })

  it('the All-Star game', () => {
    let l = createLeague({ seed: 33, userTeamIndex: 2, name: 'ASG' })
    for (let i = 0; i < 40 && !l.allStars.length; i++) l = simDays(l, 7, { stopOnOffer: true })
    expect(l.allStars.length).toBeGreaterThan(0)
    check(l, { op: 'playAllStar', kind: 'allstar', watch: true })
    check(l, { op: 'playAllStar', kind: 'allstar', watch: false })
    check(l, { op: 'playAllStar', kind: 'rising', watch: false })
  })

  it('the draft, rookie rights, re-signing, coaches, auto-sign and the emergency rebuild', () => {
    const lottery = offseasonAt('lottery')
    check(lottery, { op: 'rebuild', keep: [], fa: false })
    check(lottery, { op: 'rebuild', keep: [mine(lottery)[0].id], fa: false })
    check(lottery, { op: 'hireCoach', coachId: Object.values(lottery.coaches).find((c) => !c.teamId)!.id })
    check(lottery, { op: 'hireCoach', coachId: 'nobody' })

    const draft = offseasonAt('draft')
    check(draft, { op: 'draftSim' })
    const slot = currentSlot(draft)
    if (slot && slot.teamId === draft.userTeamId) {
      const best = draft.draft!.prospects.map((id) => draft.players[id]).sort((a, b) => b.pot - a.pot)[0]
      check(draft, { op: 'draftPick', playerId: best.id })
      check(draft, { op: 'draftAuto', pick: slot.pick })
    }
    check(draft, { op: 'draftPick', playerId: 'nobody' })

    const resign = offseasonAt('resign')
    const rights = Object.entries(resign.draftRights).filter(([, t]) => t === resign.userTeamId).map(([id]) => id)
    for (const id of rights.slice(0, 2)) {
      check(resign, { op: 'signRights', playerId: id })
      check(resign, { op: 'releaseRights', playerId: id })
    }
    check(resign, { op: 'signRights', playerId: 'nobody' })
    const expiring = mine(resign).filter((p) => p.contract && p.contract.expires <= resign.season)
    for (const p of expiring.slice(0, 3)) {
      check(resign, { op: 'offerResign', playerId: p.id, salary: p.contract!.salary, years: 2 })
      check(resign, { op: 'offerResign', playerId: p.id, salary: 1, years: 1 })
    }
    check(resign, { op: 'autoMoves', moves: planAuto(resign), label: 'Auto re-sign' })

    const fa = offseasonAt('freeAgency')
    check(fa, { op: 'autoMoves', moves: planAuto(fa), label: 'Auto-sign' })
    check(fa, { op: 'rebuild', keep: [], fa: true })
    const spot = structuredClone(fa)
    for (const p of mine(spot).slice(-3)) releasePlayer(spot, p.id)
    for (const p of Object.values(spot.players).filter((x) => !x.teamId && !x.retired).sort((a, b) => b.pot - a.pot).slice(0, 2)) check(spot, { op: 'offerFa', teamId: spot.userTeamId, playerId: p.id, salary: Math.round(currentAsk(spot, p) * 1.3), years: 2 })
  }, 120_000)

  it('MyCareer moves', () => {
    const t = BUILD_TEMPLATES[1]
    const fresh = createCareerLeague({ seed: 5, name: 'C', build: { max: t.max, pos: t.pos, first: 'A', last: 'B', heightIn: 76 } })
    const prompts = pickPrompts(fresh)
    check(fresh, { op: 'careerDraftAnswer', promptId: prompts[0].id, choice: 0 })
    check(fresh, { op: 'careerDraftAnswer', promptId: 'nope', choice: 0 })
    const answered = structuredClone(fresh)
    prompts.forEach((p, i) => answerDraftPrompt(answered, p.id, i % p.choices.length))
    check(answered, { op: 'careerDraftResolve' })
    const rng = new Rng(answered.rng)
    resolveCareerDraft(answered, rng)
    const active = answered
    check(active, { op: 'careerAlertClear' })
    check(active, { op: 'careerRename', first: 'Neo', last: 'Anderson' })
    check(active, { op: 'careerRename', first: '', last: '' })
    const rich = structuredClone(active)
    rich.career!.sp = 500
    check(rich, { op: 'careerBuyTraining', group: 'shooting', tier: TRAINING_TIERS[0] })
    check(rich, { op: 'careerBuyTraining', group: 'shooting', tier: TRAINING_TIERS[2] })
    check(active, { op: 'careerBuyTraining', group: 'shooting', tier: TRAINING_TIERS[2] }) // can't afford it
    check(rich, { op: 'careerBuyBadge', id: BADGE_IDS[0] })
    check(active, { op: 'careerBuyBadge', id: BADGE_IDS[0] })
    check(rich, { op: 'careerChooseOffer', index: 0 })
    check(active, { op: 'careerRetire', choice: 'refuse' })
    check(active, { op: 'careerRetire', choice: 'force' })

    // The Agent: loyalty, availability, requests and the offers they bring.
    check(active, { op: 'careerDeclareLoyal' })
    const loyal = structuredClone(active)
    runGm(loyal, { op: 'careerDeclareLoyal' })
    check(loyal, { op: 'careerDeclareLoyal' }) // already loyal: a notice
    check(loyal, { op: 'careerRetractLoyalty' })
    check(active, { op: 'careerSetAvailable', on: true })
    check(active, { op: 'careerSetPreferred', teamIds: Object.keys(active.teams).slice(0, 2) })
    check(active, { op: 'careerRequestTrade', shortlist: Object.keys(active.teams).slice(1, 3) })
    const asked = structuredClone(active)
    runGm(asked, { op: 'careerRequestTrade' })
    check(asked, { op: 'careerRequestTrade' }) // one open request at a time: a notice
    const mates = Object.values(active.players).filter((p) => p.teamId === active.userTeamId && p.id !== active.career!.playerId)
    check(active, { op: 'careerRequestTeammateTrade', targetId: mates[0].id })
    check(active, { op: 'careerRequestTeammateTrade', targetId: 'nobody' })
    const withOffers = structuredClone(active)
    withOffers.career!.agent = { loyal: null, tradeOffers: [{ toTeamId: Object.keys(active.teams).find((id) => id !== active.userTeamId)!, back: [], text: 'x' }], tradeOffersFor: { kind: 'self', targetId: active.career!.playerId } }
    check(withOffers, { op: 'careerPickTradeOffer', index: 0 })
    check(withOffers, { op: 'careerPickTradeOffer', index: 7 }) // no such offer: a notice
    check(withOffers, { op: 'careerDeclineTradeOffers' })

    const off = retiredCareer()
    check(off, { op: 'careerRebirth', build: NEW_BUILD })
    check(retiredCareer(11, false), { op: 'careerRebirth', build: NEW_BUILD }) // mid-season: refused
  }, 120_000)

  it('every op the app can send is covered above', () => {
    const all: GmMutation['op'][] = [
      'autoMoves', 'rebuild', 'trade', 'claimWaiver', 'offerFa', 'offerResign', 'hireCoach', 'startTraining', 'stopTraining', 'release',
      'draftPick', 'draftAuto', 'draftSim', 'signRights', 'releaseRights', 'inboxMark', 'inboxReadAll', 'respondOffer', 'setRotation',
      'playAllStar', 'careerChooseOffer', 'careerRetire', 'careerRebirth', 'careerRename', 'careerAlertClear', 'careerDraftAnswer',
      'careerDraftResolve', 'careerBuyBadge', 'careerBuyTraining',
      'careerDeclareLoyal', 'careerRetractLoyalty', 'careerSetAvailable', 'careerRequestTrade', 'careerRequestTeammateTrade',
      'careerPickTradeOffer', 'careerDeclineTradeOffers', 'careerSetPreferred',
    ]
    for (const op of all) expect(isGmMutation({ op }), op).toBe(true)
    expect(isGmMutation({ op: 'answerEvent' })).toBe(false)
    for (const op of all) expect(seen.get(op)?.ok, `${op} succeeded at least once`).toBeGreaterThan(0)
    // Most moves are small patches, not the whole league.
    const patched = [...seen.values()].reduce((t, r) => t + r.patched, 0)
    const whole = [...seen.values()].reduce((t, r) => t + r.whole, 0)
    expect(patched).toBeGreaterThan(whole * 3)
  })

  it('a move through the handler keeps the league (and a refused one still keeps it)', () => {
    const handle = createHandler()
    let mineL = mid()
    const first = handle({ id: 1, cmd: { type: 'simDays', days: 1 }, league: structuredClone(mineL) })
    if ('error' in first) throw new Error(first.error)
    mineL = first.patch ? applyPatch(mineL, first.patch) : first.league!
    const p = mine(mineL)[2]
    const r = handle({ id: 2, cmd: { type: 'mutate', mutation: { op: 'release', playerId: p.id } }, keptKey: first.kept })
    if ('error' in r) throw new Error(r.error)
    expect(r.patch).toBeDefined()
    mineL = applyPatch(mineL, r.patch!)
    expect(json(mineL)).toBe(json(handle.savable()))
    // Refused: replies with the engine's words, keeps the same league under a new key.
    const bad = handle({ id: 3, cmd: { type: 'mutate', mutation: { op: 'claimWaiver', teamId: mineL.userTeamId, playerId: 'nobody' } }, keptKey: r.kept })
    expect(bad).toMatchObject({ gmError: 'That player is no longer on waivers.' })
    expect(json(handle.savable())).toBe(json(mineL))
    const next = handle({ id: 4, cmd: { type: 'simDays', days: 1 }, keptKey: (bad as { kept: number }).kept })
    expect('error' in next).toBe(false)
  })
})
