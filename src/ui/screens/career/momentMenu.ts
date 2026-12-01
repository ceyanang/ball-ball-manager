import type { MomentOption } from '../../../engine/sim/moments'

/** Shots and moves are buttons on the card; every pass option lives behind the "Pass ▸" menu. */
export function splitOptions(options: MomentOption[]): { main: MomentOption[]; passes: MomentOption[] } {
  return { main: options.filter((o) => o.group !== 'pass'), passes: options.filter((o) => o.group === 'pass') }
}

/** "Smith — Guarded": the teammate and how well he is covered. */
export const passLabel = (o: MomentOption): string => `${o.label.replace(/^Pass to /, '')}${o.coverage ? ` — ${o.coverage}` : ''}`
