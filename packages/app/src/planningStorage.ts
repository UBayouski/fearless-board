import type { PlannedSetup } from './components/PlanSetup'

export function plannedGamesStorageKey(setup: PlannedSetup): string {
  const teams = setup.teamIds.map(encodeURIComponent).join('.')
  const players = setup.playerIds.map(encodeURIComponent).join('.')
  return `fearless-board:plan:${teams}&r=${players}&bo=${setup.seriesLength}`
}