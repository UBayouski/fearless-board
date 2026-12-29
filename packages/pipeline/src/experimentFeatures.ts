import type { PickRow, SeriesDraft } from '@fearless-board/shared'
import type { PickExampleRecord } from './model.ts'

const dayMs = 24 * 60 * 60 * 1000

export const experimentFeatureKeys = {
  teamComfort: 'teamComfort',
  recentProPresence: 'recentProPresence',
  playerRecentShare: 'playerRecentShare',
} as const

export function addExperimentFeatures(
  records: readonly PickExampleRecord[],
  picks: readonly PickRow[],
  drafts: readonly SeriesDraft[],
): PickExampleRecord[] {
  const picksByTeam = new Map<string, PickRow[]>()
  const picksByPlayer = new Map<string, PickRow[]>()
  for (const pick of picks) {
    const teamPicks = picksByTeam.get(pick.teamId) ?? []
    teamPicks.push(pick)
    picksByTeam.set(pick.teamId, teamPicks)
    const playerPicks = picksByPlayer.get(pick.playerId) ?? []
    playerPicks.push(pick)
    picksByPlayer.set(pick.playerId, playerPicks)
  }
  for (const playerPicks of picksByPlayer.values()) {
    playerPicks.sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)
      || a.seriesId.localeCompare(b.seriesId)
      || a.gameNumber - b.gameNumber)
  }

  const games = drafts.flatMap(draft => draft.games
    .filter(game => game.picks.length > 0 || game.actions.length > 0)
    .map(game => ({ scheduledStart: draft.scheduledStart, picks: game.picks, actions: game.actions })))
  const recentGamesByChampion = (date: string) => {
    const cutoff = Date.parse(date) - 14 * dayMs
    const counts = new Map<string, number>()
    let gameCount = 0
    for (const game of games) {
      const start = Date.parse(game.scheduledStart)
      if (start >= Date.parse(date) || start < cutoff) continue
      gameCount++
      const present = new Set(game.picks.map(pick => pick.championId))
      for (const action of game.actions) present.add(action.championId)
      for (const championId of present) counts.set(championId, (counts.get(championId) ?? 0) + 1)
    }
    return { counts, gameCount }
  }

  return records.map(record => {
    const dateTime = Date.parse(record.seriesDate)
    const teamCutoff = dateTime - 90 * dayMs
    const teamPicks = (picksByTeam.get(record.teamId) ?? []).filter(pick => {
      const start = Date.parse(pick.scheduledStart)
      return start < dateTime && start >= teamCutoff
    })
    const teamCounts = new Map<string, number>()
    for (const pick of teamPicks) teamCounts.set(pick.championId, (teamCounts.get(pick.championId) ?? 0) + 1)

    const playerPicks = (picksByPlayer.get(record.example.playerId) ?? [])
      .filter(pick => pick.scheduledStart < record.seriesDate)
      .slice(-20)
    const playerCounts = new Map<string, number>()
    for (const pick of playerPicks) playerCounts.set(pick.championId, (playerCounts.get(pick.championId) ?? 0) + 1)

    const proPresence = recentGamesByChampion(record.seriesDate)
    return {
      ...record,
      example: {
        ...record.example,
        candidates: record.example.candidates.map(candidate => ({
          ...candidate,
          features: {
            ...candidate.features,
            teamComfort: Math.log(((teamCounts.get(candidate.championId) ?? 0) + 0.5) / (teamPicks.length + 40)),
            recentProPresence: Math.log(((proPresence.counts.get(candidate.championId) ?? 0) + 0.5) / (proPresence.gameCount + 40)),
            playerRecentShare: Math.log(((playerCounts.get(candidate.championId) ?? 0) + 0.5) / (playerPicks.length + 40)),
          },
        })),
      },
    }
  })
}