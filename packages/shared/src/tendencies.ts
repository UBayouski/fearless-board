import type { ChampionTendency, GameDraft, SeriesDraft, TeamTendencies } from './types.ts'
import { DRAFT_ORDER } from './model.ts'

const DAY_MS = 24 * 60 * 60 * 1000

interface RankedCount {
  count: number
  lastUsed: string
}

interface GameBucket {
  games: number
  bans: Map<string, RankedCount>
  firstPicks: Map<string, RankedCount>
  newPicks: { count: number; of: number }
}

interface ValidGame {
  series: SeriesDraft
  game: GameDraft
  firstTeamId: string
  actions: GameDraft['actions']
}

function addCount(counts: Map<string, RankedCount>, championId: string, date: string): void {
  const entry = counts.get(championId)
  if (entry) {
    entry.count++
    if (date > entry.lastUsed) entry.lastUsed = date
  } else {
    counts.set(championId, { count: 1, lastUsed: date })
  }
}

function topChampions(counts: Map<string, RankedCount>, limit: number): ChampionTendency[] {
  return [...counts.entries()]
    .sort(([aId, a], [bId, b]) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed) || (aId < bId ? -1 : aId > bId ? 1 : 0))
    .slice(0, limit)
    .map(([championId, entry]) => ({ championId, count: entry.count }))
}

function validGame(game: GameDraft, firstTeamId: string, secondTeamId: string): boolean {
  if (game.actions.length !== DRAFT_ORDER.length) return false
  const actions = [...game.actions].sort((a, b) => a.order - b.order)
  return actions.every((action, index) => {
    const [order, type] = DRAFT_ORDER[index].split('-') as ['1' | '2', 'b' | 'p']
    return action.order === index + 1
      && action.teamId === (order === '1' ? firstTeamId : secondTeamId)
      && action.type === (type === 'b' ? 'ban' : 'pick')
  })
}

function emptyBucket(): GameBucket {
  return { games: 0, bans: new Map(), firstPicks: new Map(), newPicks: { count: 0, of: 0 } }
}

/** Summarize a team's earlier drafts, using the displayed series start as the exclusive cutoff. */
export function teamTendencies(
  earlierSeries: readonly SeriesDraft[],
  teamId: string,
  options?: { days?: number; before?: string },
): TeamTendencies {
  const before = options?.before
  const priorSeries = earlierSeries.filter(series => !before || series.scheduledStart < before)
  const teamSeries = priorSeries.filter(series => series.teamIds.includes(teamId))
  const latestPriorTime = priorSeries.reduce((latest, series) => Math.max(latest, Date.parse(series.scheduledStart)), Number.NEGATIVE_INFINITY)
  const cutoffTime = before ? Date.parse(before) : Number.isFinite(latestPriorTime) ? latestPriorTime + 1 : 0
  const days = options?.days ?? 180
  const recentFrom = cutoffTime - days * DAY_MS

  const collectValid = (seriesList: readonly SeriesDraft[]): { valid: ValidGame[]; skipped: number } => {
    const valid: ValidGame[] = []
    let skipped = 0
    for (const series of seriesList) {
      for (const game of series.games) {
        const actions = [...game.actions].sort((a, b) => a.order - b.order)
        const firstTeamId = actions[0]?.teamId
        if (!firstTeamId || !series.teamIds.includes(firstTeamId)) {
          skipped++
          continue
        }
        const secondTeamId = series.teamIds.find(id => id !== firstTeamId)
        if (!secondTeamId) {
          skipped++
          continue
        }
        if (!validGame(game, firstTeamId, secondTeamId)) {
          skipped++
          continue
        }
        valid.push({ series, game, firstTeamId, actions })
      }
    }
    return { valid, skipped }
  }

  const inRecentWindow = teamSeries.filter(series => Date.parse(series.scheduledStart) >= recentFrom)
  const recent = collectValid(inRecentWindow)
  const useAll = recent.valid.length < 10
  const selectedSeries = useAll ? teamSeries : inRecentWindow
  const selected = useAll ? collectValid(selectedSeries) : recent

  const phase1Bans = new Map<string, RankedCount>()
  const phase2Bans = new Map<string, RankedCount>()
  const whenFirst = { games: 0, champions: new Map<string, RankedCount>() }
  const whenSecond = { games: 0, champions: new Map<string, RankedCount>() }
  const buckets = [emptyBucket(), emptyBucket(), emptyBucket()]

  // Novelty always uses earlier series only, never another game in this series.
  const chronologicalSeries = [...priorSeries].sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
  const previouslyPicked = new Map<string, Set<string>>()
  const selectedGames = [...selected.valid].sort((a, b) => a.series.scheduledStart.localeCompare(b.series.scheduledStart)
    || a.series.seriesId.localeCompare(b.series.seriesId)
    || a.game.gameNumber - b.game.gameNumber)
  let priorSeriesIndex = 0
  for (let index = 0; index < selectedGames.length;) {
    const date = selectedGames[index].series.scheduledStart
    while (priorSeriesIndex < chronologicalSeries.length && chronologicalSeries[priorSeriesIndex].scheduledStart < date) {
      for (const game of chronologicalSeries[priorSeriesIndex].games) {
        for (const pick of game.picks) {
          const champions = previouslyPicked.get(pick.playerId) ?? new Set<string>()
          champions.add(pick.championId)
          previouslyPicked.set(pick.playerId, champions)
        }
      }
      priorSeriesIndex++
    }

    let end = index + 1
    while (end < selectedGames.length && selectedGames[end].series.scheduledStart === date) end++
    for (const { game, firstTeamId, actions } of selectedGames.slice(index, end)) {
      const teamActions = actions.filter(action => action.teamId === teamId)
      const bans = teamActions.filter(action => action.type === 'ban')
      const phase1ForGame = new Set<string>()
      const phase2ForGame = new Set<string>()
      for (const action of bans) {
        const actionIndex = action.order - 1
        const gameCounts = actionIndex < 6 ? phase1ForGame : phase2ForGame
        if (gameCounts.has(action.championId)) continue
        gameCounts.add(action.championId)
        addCount(actionIndex < 6 ? phase1Bans : phase2Bans, action.championId, date)
      }

      const firstPick = teamActions.find(action => action.type === 'pick')
      if (!firstPick) continue
      const firstPickStats = teamId === firstTeamId ? whenFirst : whenSecond
      firstPickStats.games++
      addCount(firstPickStats.champions, firstPick.championId, date)

      const gameBucket = game.gameNumber === 1 ? buckets[0] : game.gameNumber === 2 ? buckets[1] : game.gameNumber >= 3 && game.gameNumber <= 5 ? buckets[2] : null
      if (!gameBucket) continue
      gameBucket.games++
      for (const championId of new Set(bans.map(action => action.championId))) addCount(gameBucket.bans, championId, date)
      addCount(gameBucket.firstPicks, firstPick.championId, date)

      const teamPicks = game.picks.filter(pick => pick.teamId === teamId)
      for (const pick of teamPicks) {
        gameBucket.newPicks.of++
        if (!previouslyPicked.get(pick.playerId)?.has(pick.championId)) gameBucket.newPicks.count++
      }
    }
    index = end
  }

  const dateRange = selected.valid.map(({ series }) => series.scheduledStart).sort()
  const byGame = buckets.map((bucket, index) => ({
    game: (index === 0 ? 1 : index === 1 ? 2 : '3-5') as 1 | 2 | '3-5',
    games: bucket.games,
    bans: topChampions(bucket.bans, 3),
    firstPicks: topChampions(bucket.firstPicks, 3),
    newPicks: bucket.newPicks,
  })) as TeamTendencies['byGame']

  return {
    games: selected.valid.length,
    skipped: selected.skipped,
    from: dateRange[0] ?? null,
    to: dateRange[dateRange.length - 1] ?? null,
    window: useAll ? 'all' : '180d',
    phase1Bans: topChampions(phase1Bans, 5),
    phase2Bans: topChampions(phase2Bans, 5),
    firstPicks: {
      whenFirst: { games: whenFirst.games, champions: topChampions(whenFirst.champions, 5) },
      whenSecond: { games: whenSecond.games, champions: topChampions(whenSecond.champions, 5) },
    },
    byGame,
  }
}