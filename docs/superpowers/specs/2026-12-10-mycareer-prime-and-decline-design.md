# MyCareer: Enter Your Prime + Age Decline (design)

Status: draft for owner approval. Date: 2026-12-10.

## Intent
At 99 OVR a MyCareer player stops growing and feels stagnant, even with maxed badges, and he can win MVPs at 37, which is unrealistic. Real 99s (LeBron) have a prime, decline from about 30, and are still a solid third option at 40. Two features fix this:

1. **Enter your prime**: a paid, temporary, sim-only performance boost.
2. **Real age decline**: from about 30 ratings genuinely lose points, and those points cannot be bought back. The shop's real question becomes "how much of the max can I still buy".

## Goals
- A 99 OVR player is about 89 by 36, with decline starting around 30.
- Prime is worth about +20% scoring (20 ppg to about 25, 25 to high 20s / low 30s), assists and rebounds about +1 to 2 depending on archetype. It scales with usage and role, so a third option gains less than a go-to scorer.
- Decline permanently lowers each rating's ceiling; training and the Badge Store can only fill up to the ceiling.
- Leaving a late prime hurts.
- Old careers keep working.

## Non-goals / anti-goals
- No change to GM leagues (non-career players keep their current aging).
- No hidden penalty that makes the shop lie: what the shop shows as buyable must be real.
- Prime must never edit stored ratings or OVR (it would be a way to cap-break the shop).
- A 99 with a prime should not become unbeatable; check league scoring still sane.

## Decisions (owner)
- **Prime**: bought for about 100 SP at age 22-28, lasts 4 years, once per career (assumed, owner confirmed "yes" to once-only? -> asked, treat as once; see Open).
- **Boost**: about +20% on the player's output, sim-only (like badges / play styles), reverts when the prime ends.
- **Decline model "A"**: every rating loses the same points; the ceiling drops by the same amount. No squeeze of high ratings.
- **Per-rating points lost** (approach 1): each rating tracks permanent points lost; ceiling = 99 minus that. Athletic ratings lose faster. Training / Badge Store cap at the ceiling. Nothing can reduce lost points.
- **Durability**: `overallDurability` of 70+ slows all loss; below 70 is the baseline rate.
- **Exit hit**: leaving a prime at 30 or later costs a one-time extra loss of 2 points on every rating per prime year spent past age 29 (enter at 28, leave at 32 = 4 extra). Athletic ratings take most of it. Softened by durability like normal aging. A prime that ends before 30 has no extra hit.

## Approaches considered
1. Per-rating points lost (chosen): real stored loss, athletic-weighted, shop shows true max.
2. Sim/OVR-only age penalty: rejected, ratings would not really drop and the shop would misreport.
3. One global age-loss number: rejected, cannot make athleticism fall faster than skill.

## Today (for the builder)
- `src/engine/career/growth.ts` `ageCareerPlayer`: aging starts at 32, about 0.8 + 0.7*(age-31) points a year, athletic 3x weight, no durability, trainable back; POT 99 until 30.
- `training.ts` (SP, trainings, Badge Store); `careerOvr.ts` is the one OVR seam; effects live in sim via `GameMods.career`, `sim/moments.ts`; badge/play-style effects exist only inside `simGame`.
- `scouting.ts` `scoutedPot` values him on observed growth rate to 27, so the new ceiling should feed it.

## Calibration target
- Baseline: 99 OVR at 30 ends about 89 at 36, i.e. about 1.5-2 points a year, ramping.
- After build, run a quick league sim of careers at **80, 85, 90 and 99** starting OVR through their decline (no prime, prime at 24, late prime at 28) and report OVR by age, ppg, and award counts. MVP at 37 should be gone for a 99.

## Left to the builder
Exact yearly loss curve (to hit the 89-at-36 target), the athletic weighting, durability slope above 70, the exact prime multiplier per stat / archetype, UI (Development screen prime card with SP price and a ceiling readout per rating), save migration for old careers (start with zero points lost), and whether old careers past 30 get a one-time catch-up.

## Open (owner can say later)
- Once per career for prime (assumed yes).
- Whether an old career past 30 starts clean or gets caught up.
