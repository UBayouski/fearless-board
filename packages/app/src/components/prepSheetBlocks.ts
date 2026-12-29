import type { GamePlan, SeriesDraft, TeamTendencies } from '@fearless-board/shared'
import { banGapPoints } from '@fearless-board/shared'
import { pctText, PLANNING_PICKS, ROLES } from '../ui'
import { selectBanAdvice, selectDenialAdvice } from './railAdvice'

export interface PrepSheetBlock {
  id: string
  title: string
  lines: string[]
}

export function buildPrepSheetBlocks({
  draft,
  plan,
  gameNumber,
  teamId,
  asOf,
  tendencies,
  teamNames,
  championNames,
}: {
  draft: SeriesDraft
  plan: GamePlan
  gameNumber: number
  teamId: string
  asOf: string
  tendencies: Record<string, TeamTendencies>
  teamNames: ReadonlyMap<string, string>
  championNames: ReadonlyMap<string, string>
}): PrepSheetBlock[] {
  const teamName = (id: string) => teamNames.get(id) ?? id
  const championName = (id: string) => championNames.get(id) ?? id
  const opponent = draft.teamIds.find(id => id !== teamId) ?? draft.teamIds[1]
  const burnedGames = draft.games.filter(game => game.gameNumber < gameNumber)
  const burnedLines = burnedGames.length === 0
    ? ['No champions burned yet.']
    : burnedGames.map(game => `Game ${game.gameNumber}: ${draft.teamIds.map(id => {
      const champions = game.picks.filter(pick => pick.teamId === id).map(pick => championName(pick.championId))
      return `${teamName(id)} — ${champions.length > 0 ? champions.join(', ') : 'no picks recorded'}`
    }).join('; ')}`)

  const opponentPlayers = plan.players.find(([id]) => id === opponent)?.[1]
  const forecastLines = ROLES.flatMap(role => {
    const player = opponentPlayers?.get(role)
    if (!player) return []
    const likelihoods = player.likelihoods.slice(0, PLANNING_PICKS)
    const picks = likelihoods.map(entry => `${championName(entry.championId)} (${pctText(entry.probability)})`).join(', ')
    return [`${player.playerName} (${role}): ${picks || 'no available forecasts'}`]
  })

  const bans = selectBanAdvice(plan, teamId)
  const banLines = bans.map(entry => {
    const from = entry.opponentHits[0]?.playerName ?? 'opponent'
    const gap = banGapPoints(entry.threatFromOpponent, entry.threatFromOwn)
    return `${championName(entry.championId)} +${gap} points — ${from} ${pctText(entry.threatFromOpponent)}, your side ${pctText(entry.threatFromOwn)}`
  })
  const denialLines = selectDenialAdvice(plan, teamId).map(entry => {
    const from = entry.opponentHits[0]?.playerName ?? 'the opponent'
    return `${championName(entry.championId)} ${pctText(entry.ownProbability)} — for ${entry.ownPlayerName}, takes it from ${from} (${pctText(entry.threatFromOpponent)})`
  })

  const habits = tendencies[opponent]
  const habitLines = habits ? [
    `${habits.games} valid games, ${habits.skipped} skipped; ${habits.from?.slice(0, 10) ?? 'date unknown'} to ${habits.to?.slice(0, 10) ?? 'date unknown'}; ${habits.window} window`,
    `Phase 1 bans (${habits.games} games): ${formatTendencies(habits.phase1Bans, habits.games, championName)}`,
    `Phase 2 bans (${habits.games} games): ${formatTendencies(habits.phase2Bans, habits.games, championName)}`,
    `First pick when acting first (${habits.firstPicks.whenFirst.games} games): ${formatTendencies(habits.firstPicks.whenFirst.champions, habits.firstPicks.whenFirst.games, championName)}`,
    `First pick when acting second (${habits.firstPicks.whenSecond.games} games): ${formatTendencies(habits.firstPicks.whenSecond.champions, habits.firstPicks.whenSecond.games, championName)}`,
    ...habits.byGame.map(bucket => {
      const label = bucket.game === '3-5' ? 'Games 3–5' : `Game ${bucket.game}`
      return `${label} (${bucket.games} games): bans ${formatTendencies(bucket.bans, bucket.games, championName)}; first picks ${formatTendencies(bucket.firstPicks, bucket.games, championName)}; new picks ${bucket.newPicks.count} of ${bucket.newPicks.of}`
    }),
  ] : ['No earlier team tendencies are available.']

  return [
    {
      id: 'matchup',
      title: draft.event,
      lines: [`${teamName(draft.teamIds[0])} vs ${teamName(draft.teamIds[1])}`, `Game ${gameNumber} · Data up to ${asOf}`],
    },
    { id: 'burned', title: 'Burned champions by game', lines: burnedLines },
    { id: 'forecasts', title: `${teamName(opponent)} player forecasts`, lines: forecastLines.length > 0 ? forecastLines : ['No player forecasts are available.'] },
    { id: 'bans', title: `Bans to consider for ${teamName(teamId)}`, lines: banLines.length > 0 ? banLines : ['No ban stands out.'] },
    { id: 'denial', title: 'Picks that also deny', lines: denialLines.length > 0 ? denialLines : ['No denial picks are available.'] },
    { id: 'habits', title: `${teamName(opponent)} habits`, lines: habitLines },
  ]
}

function formatTendencies(
  entries: { championId: string; count: number }[],
  games: number,
  name: (championId: string) => string,
): string {
  return entries.length > 0 ? entries.map(entry => `${name(entry.championId)} ${entry.count} of ${games}`).join(', ') : '—'
}