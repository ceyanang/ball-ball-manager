# MyCareer character customizer + more face art — design

Date: 2026-12-01 · Status: awaiting owner approval · Size: project

## Intent
In the MyCareer builder the owner wants to design their player's look (every face part), not get a random face. At the same time the face art grows: more hairstyles, beard styles and other parts, with each heritage getting good styles of its own. The owner said: "control all of the eyes, nose, beard, mouth, hair, all those options" and "make more svg paths, it's okay."

## Goals
- A **Look** section in `Builder.tsx` with a live portrait and a picker for every part: head, skin, ears, eyes, eye colour, brows, nose, mouth, hair, hair colour, beard, extras (accessory). Each option cell previews that option on the player's current face, so choices are visual.
- "Randomize all" and per-part "randomize" (weighted by the chosen heritage, same tables the league uses).
- The chosen look is saved on his player and shows everywhere his portrait appears (roster, box score, watch card, etc.). Greying and receding still age him.
- New art appended to every part list, with per-heritage weights so random players use it too.

## Non-goals
- A mid-career barber/makeover screen (the saved look makes it easy later; not now).
- Body, jersey, shoes or height-driven art; customizing anyone but the followed player; name generation.
- Restricting combinations. Every part works with every other (my call, below).

## Anti-goals
- Any change to sim, ratings, OVR or contracts. Face code never touches the league `Rng`.
- Existing saves breaking, or most existing players getting new faces.

## Constraints (from the code)
- Today a face = `generateFace(faceSeed)` + `ageFace(age)`, drawn by `ui/face/Face.tsx` from `ui/face/parts.tsx` (hand-drawn paths in a 100×120 viewBox). Heritage lives in the seed's low 3 bits (`face/heritage.ts`).
- Adding variants changes the range of `rng.int`/`rng.weighted`, which would reshuffle every existing face. So the legacy roll must stay frozen (see Approach).
- `Player` is saved in `League` v16; adding a field means v17 + migration. Saves are JSON.
- Hair styles 36–45 exist for the square heads (heads 2 and 6); other cap-like styles look like a receding hairline there.

## Approaches
- **A. Store the chosen look on the player (picked).** Optional `Player.face` with the 12 part indices; `Face` renders it when present, otherwise rolls from the seed. Trade-off: save version bump and every `<Face>` call site needs to pass it.
- **B. Pack choices into `faceSeed` (rejected).** Too many bits for 12 parts at this variety; would force cutting options, against "full".

## Design
1. **Types/engine** (`engine/face/look.ts`): `FaceLook` = the 12 indices (no grey/recede). `lookOf(player)` → stored look or `generateFace(seed)`. `randomLook(rng, heritage)` and `randomPart(...)` reuse the weight tables. `normalizeLook` clamps junk indices. Pure TS, no DOM.
2. **Frozen legacy roll + new-art pass.** `generateFace` keeps rolling with the old variant counts (`LEGACY_VARIANTS`) so existing faces are bit-identical. Then a second stream seeded from `seed ^ constant` may swap each part to a new-art index with a per-part chance (hair and beard ~25%, other parts ~10%, tunable constants). New heritage weights pick which new index. So most existing players are unchanged and a minority gain a new style (owner accepted this).
3. **New art** (appended after existing indices; targets, not fixed counts): hair ~+24 (about 6 per heritage: e.g. taper fade with line-up, bantu knots, braided ponytail, big twist-out, finger waves; man-bun with shaved sides, long surfer, comb-over, slick undercut, buzz with edge-up, etc.), beards ~+12 (chinstrap, anchor, balbo, mutton chops, handlebar, French fork, long full, braided, stubble variants), plus ~+3 each of eyes, nose, mouth, brows, head shapes, and ~+6 accessories (eye black, scar, earrings, durag/bandana, headband variants). Beard weights become heritage-specific for the new indices only; old indices keep the uniform weight.
4. **Rendering**: `Face` takes an optional `look` prop; call sites pass `player.face`. Hair art must read on both round and square heads for the customizer, so new styles are drawn to cover temples on every head; random rolls still use the head-family rules.
5. **Save**: `Player.face?: FaceLook`; `CURRENT_VERSION` 17 and `league/create.ts` version 17; migration just bumps the version (field is optional); `save/db.ts` validation normalizes a present `face`. CLAUDE.md save-format note updated.
6. **Career creation**: `CareerBuildInput.look?: FaceLook`; `createCareerLeague` sets `p.face` (normalized). `heritage` still sets the seed's heritage bits (used for names and weights). Rebirth opens a fresh Builder (no carry-over of the look).
7. **Builder UI**: portrait (age 19, MyCareer team colours) + category chips + option grid of live previews + Randomize all / Randomize this part. Heritage select stays and drives the randomizer.
8. **Dev**: `/dev/faces` gets the new art and a column for the new indices.

## Tests
- Legacy regression: with the new-art pass off, `generateFace` equals the pre-change output for a fixed seed set (snapshot taken before changing code).
- Existing `faceParts.test.ts` render-all-variants and tables-in-range tests cover the new art automatically.
- `look.ts`: normalize clamps, random look valid per heritage, chosen look survives `createCareerLeague`, v16→v17 migration, `db.ts` rejects/normalizes bad `face`.
- Builder UI test: picking parts updates the look passed to `newCareer`.

## My calls (change any of these)
- Any combination allowed, no hair/head restrictions in the picker.
- Existing-player drift via the second stream (hair/beard ~25%, others ~10%).
- Rebirth starts with a fresh look rather than copying the previous one.
- No subagent builder-check; I read this as the builder myself.

## Left to the builder
Exact counts and art of each new style, the preview-grid layout details, per-part chance constants, and which `<Face>` call sites pass `look` (all that show a player).
