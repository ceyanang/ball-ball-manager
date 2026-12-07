import type { BadgeId, BadgeTier } from './catalog'

/** A badge gained (new or upgraded) at a judgment. */
export interface BadgeEvent { playerId: string; teamId: string | null; id: BadgeId; tier: BadgeTier; season: number; day: number; inSeason: boolean }
