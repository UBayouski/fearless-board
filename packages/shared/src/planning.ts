import type { DraftAction, GameDraft, PickRow, PlayerPick, Role, RoleContext, RoleCounts, SeriesDraft } from './types.ts'

const ROLES: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']
const DAY_MS = 24 * 60 * 60 * 1000

/** Role-level pick counts and the champion pool available immediately before `date`. */
export function roleContextAsOf(picks: readonly PickRow[], playerRole: ReadonlyMap<string, Role | null>, date: string): RoleContext {
  const earlierPicks = picks.filter(pick => pick.scheduledStart < date)
  const seen = new Set(earlierPicks.map(pick => pick.championId))
  if (seen.size < 80) return { roleCounts: {}, championsSeen: [...seen] }

  const cutoff45 = Date.parse(date) - 45 * DAY_MS
  const roleCounts: RoleCounts = {}
  for (const role of ROLES) {
    const recent = new Map<string, number>()
    const all = new Map<string, number>()
    let total45 = 0
    let totalAll = 0

    for (const pick of earlierPicks) {
      if (playerRole.get(pick.playerId) !== role) continue
      all.set(pick.championId, (all.get(pick.championId) ?? 0) + 1)
      totalAll++
      if (Date.parse(pick.scheduledStart) >= cutoff45) {
        recent.set(pick.championId, (recent.get(pick.championId) ?? 0) + 1)
        total45++
      }
    }

    const champions: Record<string, [number, number]> = {}
    for (const championId of new Set([...recent.keys(), ...all.keys()])) {
      champions[championId] = [recent.get(championId) ?? 0, all.get(championId) ?? 0]
    }
    roleCounts[role] = { total45, totalAll, champions }
  }

  return { roleCounts, championsSeen: [...seen] }
}

export interface PlannedGameInput {
  actions: readonly DraftAction[]
  picks: readonly PlayerPick[]
}

export interface PlannedSeriesInput {
  teamIds: [string, string]
  /** Team A's five player IDs, then team B's five, each in role order. */
  playerIds: readonly string[]
  asOf: string
  seriesLength: 3 | 5
  playedGames: readonly PlannedGameInput[]
  picks: readonly PickRow[]
  playerRole: ReadonlyMap<string, Role | null>
  playerNames?: Record<string, string>
}

/** Build the same series shape used by `gamePlan`, with the next unplayed game ready for planning. */
export function buildPlannedSeries(input: PlannedSeriesInput): SeriesDraft {
  const { teamIds, playerIds, asOf, seriesLength, playedGames, picks, playerRole, playerNames } = input
  if (teamIds[0] === teamIds[1]) throw new Error('A planned series requires two different teams')
  if (playerIds.length !== 10 || new Set(playerIds).size !== 10) throw new Error('A planned series requires ten distinct players')
  if (playedGames.length > seriesLength) throw new Error('Played games exceed the planned series length')
  for (const [index, game] of playedGames.entries()) {
    if (game.actions.length !== 20 || game.picks.length !== 10) {
      throw new Error(`Played game ${index + 1} must have 20 actions and 10 picks`)
    }
  }

  const context = roleContextAsOf(picks, playerRole, asOf)
  const sides = { blue: teamIds[0], red: teamIds[1] }
  const games: GameDraft[] = playedGames.map((played, index) => ({
    gameId: `planned-g${index + 1}`,
    gameNumber: index + 1,
    patch: null,
    sides,
    winnerTeamId: null,
    actions: [...played.actions],
    picks: [...played.picks],
  }))

  if (games.length < seriesLength) {
    const gameNumber = games.length + 1
    games.push({
      gameId: `planned-g${gameNumber}`,
      gameNumber,
      patch: null,
      sides,
      winnerTeamId: null,
      actions: [],
      picks: [],
    })
  }

  return {
    seriesId: 'planned',
    event: 'Planned series',
    stage: 'Planning',
    scheduledStart: asOf,
    teamIds,
    games,
    roster: {
      [teamIds[0]]: playerIds.slice(0, 5),
      [teamIds[1]]: playerIds.slice(5, 10),
    },
    ...(playerNames ? { playerNames } : {}),
    roleCounts: context.roleCounts,
    championsSeen: context.championsSeen,
  }
}