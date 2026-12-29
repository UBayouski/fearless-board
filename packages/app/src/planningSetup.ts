import type { PickRow, PlayerRef, Role, SeriesIndexEntry, TeamRef } from '@fearless-board/shared'

const ROLES: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']
const DAY_MS = 24 * 60 * 60 * 1000

export interface PlanningSetupData {
  asOf: string
  teams: TeamRef[]
  defaultTeams: [string, string] | null
  playersByRole: Record<Role, PlayerRef[]>
  recentPlayersByTeam: Record<string, Partial<Record<Role, string[]>>>
}

export function planningSetupData(
  index: readonly SeriesIndexEntry[],
  teamMap: ReadonlyMap<string, TeamRef>,
  playerMap: ReadonlyMap<string, PlayerRef>,
  picks: readonly PickRow[],
): PlanningSetupData {
  const latest = [...index].sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart) || b.seriesId.localeCompare(a.seriesId))[0]
  const asOfDate = latest ? new Date(latest.scheduledStart) : new Date(0)
  asOfDate.setUTCHours(0, 0, 0, 0)
  asOfDate.setUTCDate(asOfDate.getUTCDate() + 1)
  const asOf = asOfDate.toISOString().slice(0, 10)
  const cutoff = Date.parse(`${asOf}T00:00:00Z`) - 180 * DAY_MS
  const recentSeries = index.filter(entry => {
    const time = Date.parse(entry.scheduledStart)
    return time >= cutoff && time < Date.parse(`${asOf}T00:00:00Z`)
  })

  const latestByTeam = new Map<string, SeriesIndexEntry>()
  for (const entry of recentSeries) {
    for (const teamId of entry.teamIds) {
      const current = latestByTeam.get(teamId)
      if (!current || entry.scheduledStart > current.scheduledStart) latestByTeam.set(teamId, entry)
    }
  }

  const teams = [...latestByTeam.keys()]
    .map(teamId => teamMap.get(teamId))
    .filter((team): team is TeamRef => team !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

  const mostRecentTeams = [...latestByTeam.entries()]
    .sort((a, b) => b[1].scheduledStart.localeCompare(a[1].scheduledStart) || a[0].localeCompare(b[0]))
    .map(([teamId]) => teamId)
  const fallbackTeams = mostRecentTeams.length >= 2 ? [mostRecentTeams[0], mostRecentTeams.find(id => id !== mostRecentTeams[0])!] as [string, string] : null
  const cloud9Id = '47351'
  const cloud9Latest = latestByTeam.get(cloud9Id)
  const cloud9Opponent = cloud9Latest?.teamIds.find(id => id !== cloud9Id)
  const defaultTeams = teams.some(team => team.id === cloud9Id) && cloud9Opponent
    ? [cloud9Id, cloud9Opponent] as [string, string]
    : fallbackTeams

  const playersByRole = Object.fromEntries(ROLES.map(role => [
    role,
    [...playerMap.values()].filter(player => player.role === role).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  ])) as Record<Role, PlayerRef[]>

  const recentPlayersByTeam: Record<string, Partial<Record<Role, string[]>>> = {}
  for (const [teamId, entry] of latestByTeam) {
    const orderedPicks = picks
      .filter(pick => pick.seriesId === entry.seriesId && pick.teamId === teamId)
      .sort((a, b) => b.gameNumber - a.gameNumber)
    const byRole: Partial<Record<Role, string[]>> = {}
    for (const role of ROLES) {
      const recentPlayers = new Set<string>()
      for (const pick of orderedPicks) {
        if (playerMap.get(pick.playerId)?.role === role) recentPlayers.add(pick.playerId)
      }
      byRole[role] = [...recentPlayers]
    }
    recentPlayersByTeam[teamId] = byRole
  }

  return { asOf, teams, defaultTeams, playersByRole, recentPlayersByTeam }
}

export function rolePlayersForTeam(data: PlanningSetupData, teamId: string, role: Role): PlayerRef[] {
  const players = data.playersByRole[role]
  const recentIds = data.recentPlayersByTeam[teamId]?.[role] ?? []
  const recentOrder = new Map(recentIds.map((id, index) => [id, index]))
  return [...players].sort((a, b) => {
    const ai = recentOrder.get(a.id)
    const bi = recentOrder.get(b.id)
    if (ai !== undefined || bi !== undefined) {
      if (ai === undefined) return 1
      if (bi === undefined) return -1
      return ai - bi
    }
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  })
}

export function defaultRosterForTeam(data: PlanningSetupData, teamId: string): string[] {
  return ROLES.map(role => data.recentPlayersByTeam[teamId]?.[role]?.[0] ?? rolePlayersForTeam(data, teamId, role)[0]?.id ?? '')
}