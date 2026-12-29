/* ── URL hash helpers ─────────────────────────────────────────── */

export interface PlannedRoute {
  teamIds: [string, string]
  playerIds: string[]
  seriesLength: 3 | 5
}

export function parseHash(value = window.location.hash): { seriesId: string | null; gameNumber: number | null; plan: PlannedRoute | null } {
  const hash = value.replace(/^#/u, '')
  const params = new URLSearchParams(hash)
  const teams = params.get('plan')?.split('.') ?? []
  const players = params.get('r')?.split('.') ?? []
  const length = Number(params.get('bo'))
  const seriesLength = length === 3 || length === 5 ? length as 3 | 5 : null
  const plan = teams.length === 2 && teams[0] !== teams[1] && players.length === 10 && new Set(players).size === 10 && seriesLength !== null
    ? { teamIds: teams as [string, string], playerIds: players, seriesLength }
    : null

  return {
    seriesId: params.get('s') ?? null,
    gameNumber: params.has('g') ? Number(params.get('g')) : null,
    plan,
  }
}

export function setHash(seriesId: string, gameNumber: number) {
  window.location.hash = `s=${seriesId}&g=${gameNumber}`
}

export function setPlanHash(plan: PlannedRoute) {
  const teams = plan.teamIds.map(encodeURIComponent).join('.')
  const players = plan.playerIds.map(encodeURIComponent).join('.')
  window.location.hash = `plan=${teams}&r=${players}&bo=${plan.seriesLength}`
}

export function clearHash() {
  window.location.hash = ''
}
