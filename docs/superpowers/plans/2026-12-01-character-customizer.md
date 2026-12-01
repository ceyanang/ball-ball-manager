# Character Customizer + More Face Art Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the MyCareer builder design every part of the followed player's face, and add many more hairstyles, beards and other face parts with per-heritage odds.

**Architecture:** A saved optional `Player.face` (`FaceLook`, 12 part indices) overrides the seed-rolled face; `Face` renders it when passed `look`. The existing roll is frozen as `legacyFace(seed)` and a second seeded stream upgrades some parts to new art, so most existing faces never change. New SVG parts are appended after existing indices.

**Tech Stack:** React + TypeScript + Vite, Vitest, SVG paths in `src/ui/face/parts.tsx`, Playwright (pre-installed) for screenshots.

**Spec:** `docs/superpowers/specs/2026-12-01-character-customizer-design.md`

## Global Constraints

- Engine code (`src/engine/`) is pure TS: no React/DOM/`Math.random`; face randomness uses `Rng.fromSeed(...)`, never the league `Rng`.
- Save format: `League` version 16 → 17 (`CURRENT_VERSION` in `src/save/migrate.ts`, `version:` in `src/engine/league/create.ts`); `Player.face` is optional and JSON-serializable.
- New variants are appended after existing indices; no existing index is renumbered.
- Face parts draw in a 100×120 viewBox; head spans x 22–78, y 18–87. Square heads are `SQUARE_HEADS = [2, 6]`.
- Greying/receding (`ageFace`) must keep applying to a saved look.
- Targets: `FACE_VARIANTS` hair 46→70, facialHair 14→26, eyes 11→14, nose 11→14, mouth 12→15, brows 8→11, head 8→11, accessory 14→20 (ears and skin unchanged).
- New-art upgrade chances (tunable constants): hair 0.25, facialHair 0.25, every other part 0.10.
- CLAUDE.md: run `npm test` and `npm run typecheck` before shipping; ship to `main` and check the Pages deploy is green when all tasks are done.

## Review Focus

- A saved `face` with an out-of-range or non-integer index (hand-edited/old save) must render, not crash — covered in Task 3.
- Every hair style on every head shape, including receding > 0.8, must draw without throwing — covered in Task 5.
- Builder with heritage left on "random" still yields a complete look and a valid career — covered in Task 4.
- Old saves with no `face` field render exactly as before — covered in Tasks 2 and 3.
- The picker grid with 70 hair options must stay usable at phone width (scrolls inside its own container, no page overflow) — covered in Task 4.

---

### Task 1: Freeze the legacy roll

**Files:**
- Create: `tests/engine/fixtures/faceLegacy.json`, `tests/engine/faceLegacy.test.ts`
- Modify: `src/engine/face/face.ts`

**Interfaces:**
- Produces: `LEGACY_VARIANTS: { [K in VariantKey]: number }` (current `FACE_VARIANTS` values), `legacyFace(seed: number): FaceSpec` (today's `generateFace` body, using `LEGACY_VARIANTS` for every count), and `generateFace(seed)` now `= legacyFace(seed)` for this task. `type VariantKey` becomes exported.

- [ ] **Step 1: Capture the fixture before touching code.** Write a throwaway script (scratchpad) that imports the current `generateFace` and writes `{ seeds: [...], faces: [...] }` for 200 seeds (`encodeHeritage(i * 7919 + 13, HERITAGES[i % 5])`) to `tests/engine/fixtures/faceLegacy.json`.
- [ ] **Step 2: Write test** `legacyFace matches the frozen fixture` in `faceLegacy.test.ts`: for each fixture seed, `expect(legacyFace(seed)).toEqual(fixture.faces[i])`. Run `npx vitest run tests/engine/faceLegacy.test.ts` → FAIL (`legacyFace` not exported).
- [ ] **Step 3: Implement** by renaming the body of `generateFace` to `legacyFace`, introducing `LEGACY_VARIANTS` (copy of current numbers) used for all `n(k)` counts, and `export function generateFace(seed) { return legacyFace(seed) }`. `FACE_VARIANTS` stays equal to `LEGACY_VARIANTS` for now.
- [ ] **Step 4: Run** `npx vitest run tests/engine/faceLegacy.test.ts tests/engine/face.test.ts` → PASS.
- [ ] **Step 5: Commit** `refactor: freeze legacy face roll`.

### Task 2: `FaceLook`, `lookOf`, randomizers, and `Face` takes `look`

**Files:**
- Create: `src/engine/face/look.ts`, `tests/engine/faceLook.test.ts`
- Modify: `src/engine/types.ts` (Player), `src/ui/face/Face.tsx`, all 32 `<Face` call sites (`grep -rn "<Face\b" src`)

**Interfaces:**
- Produces in `look.ts`:
  - `type FaceLook = Omit<FaceSpec, 'grey' | 'recede'>`
  - `lookOf(p: { faceSeed: number; face?: FaceLook }): FaceLook` — stored look (normalized) or `faceLook(generateFace(seed))`
  - `normalizeLook(raw: unknown, fallback: FaceLook): FaceLook` — each part: finite integer clamped to `[0, FACE_VARIANTS[k]-1]`, otherwise the fallback's value
  - `randomLook(rng: Rng, heritage: Heritage): FaceLook` — `generateFace(encodeHeritage(rng.int(8, 2**30), heritage))` without grey/recede
  - `randomPart(rng: Rng, look: FaceLook, part: keyof FaceLook, heritage: Heritage): FaceLook` — re-rolls one part using that heritage's weights (hair uses `hairWeights(h, skin, head)`, beard `facialHairWeights`, skin/eyes/eyeColor/hairColor as in `generateFace`; other parts uniform)
- `Player.face?: FaceLook` (import type from `./face/look`).
- `Face` props gain `look?: FaceLook`; when present it replaces `generateFace(seed)` before `ageFace`.

- [ ] **Step 1: Tests** in `faceLook.test.ts`: `lookOf` returns the seed face when `face` is absent; `lookOf` returns a stored look unchanged when valid; `normalizeLook({hair: 999, eyes: -3, nose: 2.5, mouth: 'x'}, fb)` yields `hair === FACE_VARIANTS.hair - 1`, `eyes === 0`, `nose === fb.nose`, `mouth === fb.mouth`; `randomLook` is deterministic per seed and every index is in range for all 5 heritages; `randomPart` changes only the named part. Add a `Face` render test (`renderToStaticMarkup`) that a `look` with `hair: 0` draws no hair path differently from `hair: 22`. Run → FAIL.
- [ ] **Step 2: Implement** `look.ts` as specified; add `face?: FaceLook` to `Player`; add `look` prop to `Face.tsx` (`useMemo` deps include `look`).
- [ ] **Step 3: Call sites.** For every `<Face seed={X.faceSeed} age={X.age}` where `X` is a `Player`, add `look={X.face}`. Coach, `per.seed`/`a.seed` person sites, and the dev gallery are not players: leave them. Run `npm run typecheck` until clean.
- [ ] **Step 4: Run** `npx vitest run tests/engine/faceLook.test.ts tests/engine/face.test.ts` and `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: FaceLook and Face look prop`.

### Task 3: Save v17 and career creation

**Files:**
- Modify: `src/save/migrate.ts` (`CURRENT_VERSION = 17`, new `version === 16` step), `src/engine/league/create.ts:176` (`version: 17`), `src/save/db.ts` (validation), `src/engine/career/create.ts`, `CLAUDE.md`
- Test: `tests/save/faceMigration.test.ts`, `tests/engine/careerLook.test.ts`

**Interfaces:**
- Consumes: `normalizeLook`, `lookOf` from Task 2.
- Produces: `CareerBuildInput.look?: FaceLook`; `createCareerLeague` sets `players[id].face = normalizeLook(b.look, lookOf(base))` when `look` given.
- `db.ts`: for each player with a `face` property that is not an object, delete it; otherwise replace with `normalizeLook(face, lookOf(player))`.

- [ ] **Step 1: Tests.** Migration: a v16 save migrates to version 17 and players are unchanged. db: a v17 save whose player has `face: { hair: 999 }` loads with `hair === FACE_VARIANTS.hair - 1` and a full 12-key look; `face: 'junk'` is dropped. Career: `createCareerLeague({... build: { ..., look } })` stores that look on the followed player; without `look`, `face` is undefined. Run → FAIL.
- [ ] **Step 2: Implement** per the Interfaces above (migration step is just `raw = { ...raw, version: 17 }`).
- [ ] **Step 3:** In `CLAUDE.md` change "version 16" to 17 and add a line under Project basics: "Faces: `Player.face?: FaceLook` (saved part indices) overrides the seed roll; `legacyFace(seed)` is frozen so old players look the same; new art arrives through a second `seed ^ const` stream in `generateFace`; MyCareer's builder Look section writes it."
- [ ] **Step 4: Run** `npx vitest run tests/save tests/engine/careerLook.test.ts && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: save v17 with optional Player.face`.

### Task 4: Builder Look section

**Files:**
- Create: `src/ui/screens/career/LookPicker.tsx`, `tests/ui/lookPicker.test.tsx`
- Modify: `src/ui/screens/career/Builder.tsx`, `src/ui/theme.css`

**Interfaces:**
- Consumes: `FaceLook`, `randomLook`, `randomPart`, `FACE_VARIANTS`, `Face` (Task 2).
- Produces: `LookPicker({ look, onChange, heritage, rng }: { look: FaceLook; onChange: (l: FaceLook) => void; heritage: Heritage; rng: () => Rng })` and `PART_LABELS: Record<keyof FaceLook, string>` (Head shape, Skin, Ears, Eyes, Eye colour, Brows, Nose, Mouth, Hair, Hair colour, Beard, Extras).
- Builder holds `look` state, initialized `randomLook(Rng.fromSeed(seed ^ 0x100c), heritage || 'american')`; changing the heritage select re-rolls the look; `go()` passes `look` in the `build` object to `newCareer`. Heritage `''` uses `'american'` weights for randomizing.

- [ ] **Step 1: Tests** (`renderToStaticMarkup` or testing-library, matching `tests/ui/rosterPeek.test.tsx` style): picker renders a chip per part (12) and, for the selected part, one option cell per variant (`FACE_VARIANTS.hair` cells for Hair); clicking option 5 of Hair calls `onChange` with `{...look, hair: 5}`; "Randomize all" calls `onChange` with a valid look; "Randomize this part" changes only that part. Run → FAIL.
- [ ] **Step 2: Implement** `LookPicker`: large live `Face` (age 19, size ~140) + part chips + option grid, each cell a small `Face` (size ~44) of the current look with that part set. Index 0 of hair/beard/extras is labeled "None". The grid is its own scroll container (`max-height`, `overflow:auto`) so the page never scrolls sideways at 360px. Wire into `Builder.tsx` between the heritage/name row and the position chips as a `<section className="stack cb-look" aria-label="Look">`.
- [ ] **Step 3: Run** `npx vitest run tests/ui/lookPicker.test.tsx tests/ui/careerGate.test.ts && npm run typecheck` → PASS.
- [ ] **Step 4: Visual check.** `npm run dev`, use Playwright (chromium, viewport 390×844, `deviceScaleFactor: 2`) to open the Builder route and screenshot the Look section for Hair and Beard; read the screenshot and confirm no horizontal page scroll and legible previews.
- [ ] **Step 5: Commit** `feat: MyCareer builder look picker`.

### Task 5: New hairstyles (46→70)

**Files:**
- Modify: `src/ui/face/parts.tsx` (`Hair` map `P`), `src/engine/face/face.ts` (`FACE_VARIANTS.hair = 70`), `src/engine/face/tables.ts` (new-art weight maps)
- Test: `tests/engine/faceParts.test.ts` (extend)

**Interfaces:**
- Produces in `tables.ts`: `newHairWeights(h: Heritage, skin: number): W` — weights over indices 46–69 only (about 6 per heritage; `american` blends by skin as `baseHairWeights` does). Index plan (builder may reorder within ranges, record the final guide in the file's comment): 46–51 African (taper fade + line-up, bantu knots, braided ponytail, big twist-out, finger waves, low afro taper), 52–57 Asian (comb-over, two-block, low bun, long layered, buzz with edge-up, wolf cut), 58–63 Latino (slick undercut, long slick-back ponytail, curly fringe, tight fade with part, long wavy, buzz line-up), 64–69 European (man bun with shaved sides, long surfer, textured quiff, side-swept fringe, buzz, short curly).
- Every new style's path must cover the temples on **both** round heads and square heads (2, 6).

- [ ] **Step 1: Extend tests**: render every `Hair` `v` in `1..FACE_VARIANTS.hair-1` at `recede` 0, 0.5, 1 without throwing and containing a `path`; `newHairWeights(h, skin)` has indices only in `[46, 69]` and ≥ 4 positive weights for each heritage and skin in `{0,4,8,11}`. Run → FAIL.
- [ ] **Step 2: Draw** hair 46–69 in `P` (follow the existing `top` recede offset pattern), set the variant count, and write `newHairWeights`.
- [ ] **Step 3: Visual check.** Playwright screenshot of a contact sheet (render `<Face look>` with each new hair on head 0 and head 2, skin 3 and 9); read it, and redraw any style that looks broken, floats off the head, or shows skin at the temples. Repeat until all 24 read as hair.
- [ ] **Step 4: Run** `npx vitest run tests/engine/faceParts.test.ts` and `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: 24 new hairstyles`.

### Task 6: New beards (14→26)

**Files:**
- Modify: `src/ui/face/parts.tsx` (`FacialHair`), `face.ts` (`FACE_VARIANTS.facialHair = 26`), `tables.ts`
- Test: `tests/engine/faceParts.test.ts`

**Interfaces:**
- Produces: `newFacialHairWeights(h: Heritage): W` over indices 14–25 (chinstrap, anchor, balbo, mutton chops, handlebar, French fork, long full, braided, light stubble, heavy stubble, soul patch with chin line, thin chin-strap beard). Heritage-specific: each heritage ≥ 5 positive weights, none zero-sum.

- [ ] **Step 1: Extend tests**: every `FacialHair` `v` in `1..25` renders a path/group; `newFacialHairWeights` indices all in `[14, 25]`, ≥ 5 positive per heritage. Run → FAIL.
- [ ] **Step 2: Draw** cases 14–25 in the `FacialHair` switch (current `default` case stays index 13: move nothing); add weights.
- [ ] **Step 3: Visual check** as Task 5 on heads 0, 2 and skin 2, 9, with a mouth variant that is open and one closed; fix overlaps with the mouth or chin.
- [ ] **Step 4: Run** `npx vitest run tests/engine/faceParts.test.ts && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: 12 new beard styles`.

### Task 7: New head, eyes, nose, mouth, brows, accessories

**Files:**
- Modify: `src/ui/face/parts.tsx` (`HEADS`, `Eyes`, `Brows`, `Nose`, `Mouth`, `Accessory`), `face.ts` (`FACE_VARIANTS` per Global Constraints), `tables.ts` (`newPartWeights(h: Heritage): Partial<Record<'eyes'|'nose'|'mouth'|'brows'|'head'|'accessory', W>>` over the new indices only; eyes for `asian` lean on the soft almond family, others uniform)
- Test: `tests/engine/faceParts.test.ts`

**Interfaces:**
- New accessory indices 14–19: eye black, forehead scar, stud earrings pair, durag, bandana, thick headband. A new head that is flat-topped must be appended to `SQUARE_HEADS` and `SQUARE_HAIR` rules must still pass the existing tests; round new heads need no change.

- [ ] **Step 1: Extend tests**: all variants of each part render; `newPartWeights` indices are within the new ranges and `FACE_VARIANTS` values equal the Global Constraints targets. Run → FAIL.
- [ ] **Step 2: Draw/add** the new parts and weights.
- [ ] **Step 3: Visual check**: contact sheet of the new variants of each part on two skin tones; fix anything that misaligns with eyes (y≈51) or mouth.
- [ ] **Step 4: Run** `npx vitest run tests/engine/faceParts.test.ts tests/engine/face.test.ts && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: new head, eye, nose, mouth, brow and accessory art`.

### Task 8: New-art upgrade pass in `generateFace`

**Files:**
- Modify: `src/engine/face/face.ts`
- Test: `tests/engine/faceNewArt.test.ts`

**Interfaces:**
- Consumes: `legacyFace` (Task 1), `newHairWeights`, `newFacialHairWeights`, `newPartWeights` (Tasks 5–7).
- Produces: `NEW_ART_CHANCE: { hair: 0.25; facialHair: 0.25; other: 0.10 }` and `generateFace(seed) = withNewArt(legacyFace(seed), seed)` where `withNewArt` uses `Rng.fromSeed((seed ^ 0x5eed5ade) >>> 0)`; for each upgradable part (hair, facialHair, head, eyes, nose, mouth, brows, accessory) it draws `chance(p)` then picks from that part's new-art weights using the face's heritage/skin. A part set to bald/none (hair 0, facialHair 0, accessory 0) is **not** upgraded.

- [ ] **Step 1: Tests** over the 200 fixture seeds from Task 1: `generateFace` is deterministic; 55–95% of faces have `hair` equal to `legacyFace(seed).hair` (most unchanged); every non-upgraded part equals the legacy one; an upgraded hair/beard index is `>= LEGACY_VARIANTS[k]`; bald and no-beard faces stay so; all indices are `< FACE_VARIANTS[k]`. Run → FAIL.
- [ ] **Step 2: Implement** `withNewArt`.
- [ ] **Step 3: Run the whole suite** `npm test && npm run typecheck` → PASS (fix any test that assumed `generateFace` equals the old output; legacy assertions belong on `legacyFace`).
- [ ] **Step 4: Commit** `feat: new art joins random faces`.

### Task 9: Dev gallery, final checks, ship

**Files:**
- Modify: `src/ui/FaceGallery.tsx`

- [ ] **Step 1:** Add a "new art only" toggle to `/dev/faces` that renders a grid of `<Face look>` using one new index per cell for hair and beard. Screenshot it with Playwright to confirm it loads.
- [ ] **Step 2:** `npm test && npm run typecheck && npm run build` → all green.
- [ ] **Step 3:** Commit, push the branch, merge/fast-forward into `main`, `git push origin main`, then check the "Deploy to GitHub Pages" run is green (`gh api repos/ceyanang/ball-ball-manager/actions/runs?per_page=5`). Fix and re-push if red.
