import type { ChampionTendency, GamePlan, PlayerRef, Role, SeriesDraft, TeamTendencies } from '@fearless-board/shared'
import { banGapPoints } from '@fearless-board/shared'
import { burnedSharesFor, capitalise, dateText, gamesWithDateRangeText, pctText, playedSet, PLANNING_PICKS, ROLES, scoreboardDetails } from '../ui.ts'
import { picksByTeamInRoleOrder } from './gamePicks.ts'
import { likeliestHit, opponentChanceText, selectBanAdvice, selectDenialAdvice } from './railAdvice.ts'

export interface PrepSheetBlock {
  id: string
  title: string
  lines: string[]
}

export interface PrepSheetPick {
  championId: string
  championName: string
  probability: number
  onBanList: boolean
  onDenyList: boolean
  newToPlayer: boolean
}

export interface PrepSheetLanePlayer {
  playerId: string
  playerName: string
  substitute: boolean
  limitedHistory: boolean
  left: number
  burnedShare: number
  picks: PrepSheetPick[]
}

export interface PrepSheetHabitChampion extends ChampionTendency {
  championName: string
  burned: boolean
}

export interface PrepSheetHabitBucket {
  game: 1 | 2 | '3-5'
  label: string
  games: number
  message: string | null
  bans: PrepSheetHabitChampion[]
  firstPicks: PrepSheetHabitChampion[]
  newPicks: { count: number; of: number }
}

export interface PrepSheetHabits {
  teamId: string
  teamName: string
  status: 'none' | 'few' | 'available'
  message: string | null
  games: number
  dateLine: string | null
  phase1Bans: PrepSheetHabitChampion[]
  phase2Bans: PrepSheetHabitChampion[]
  firstPicksWhenFirstGames: number
  firstPicksWhenFirst: PrepSheetHabitChampion[]
  firstPicksWhenSecondGames: number
  firstPicksWhenSecond: PrepSheetHabitChampion[]
  byGame: PrepSheetHabitBucket[]
}

export interface PrepSheetContent {
  header: {
    title: string
    gameNumber: number
    matchDetails: string
    scoreBefore: { first: number; second: number } | null
    side: { teamId: string; side: 'blue' | 'red' } | null
    advisedTeam: { teamId: string; name: string }
    dataDate: string
    dataDateLabel: 'data before' | 'data up to'
    burnedCount: number
  }
  bans: {
    championId: string
    championName: string
    gapPoints: number
    threatFromOpponent: number
    threatFromOwn: number
    opponentPlayerName: string | null
  }[]
  denial: {
    championId: string
    championName: string
    ownPlayerName: string
    ownProbability: number
    threatFromOpponent: number
    opponentPlayerName: string | null
  }[]
  lanes: {
    role: Role
    advised: PrepSheetLanePlayer | null
    opponent: PrepSheetLanePlayer | null
  }[]
  habits: PrepSheetHabits
  burned: {
    gameNumber: number
    winnerTeamId: string | null
    teams: { teamId: string; teamName: string; picks: string[] }[]
  }[]
  footer: string
  sections: PrepSheetBlock[]
  text: string
}

export function buildPrepSheetContent({
  draft,
  plan,
  gameNumber,
  teamId,
  playerMap,
  plannedAsOf,
  tendencies,
  teamNames,
  championNames,
}: {
  draft: SeriesDraft
  plan: GamePlan
  gameNumber: number
  teamId: string
  playerMap: ReadonlyMap<string, PlayerRef>
  plannedAsOf?: string
  tendencies: Record<string, TeamTendencies>
  teamNames: ReadonlyMap<string, string>
  championNames: ReadonlyMap<string, string>
}): PrepSheetContent {
  const teamName = (id: string) => teamNames.get(id) ?? id
  const championName = (id: string) => championNames.get(id) ?? id
  const opponent = draft.teamIds.find(id => id !== teamId) ?? draft.teamIds[1]
  const isPlanned = plannedAsOf !== undefined
  const dataDate = dateText(plannedAsOf ?? draft.scheduledStart)
  const earlierGames = draft.games.filter(game => game.gameNumber < gameNumber).sort((a, b) => a.gameNumber - b.gameNumber)
  const scoreBefore = isPlanned ? null : {
    first: earlierGames.filter(game => game.winnerTeamId === draft.teamIds[0]).length,
    second: earlierGames.filter(game => game.winnerTeamId === draft.teamIds[1]).length,
  }
  const currentGame = draft.games.find(game => game.gameNumber === gameNumber)
  const sideName: 'blue' | 'red' | null = currentGame?.sides.blue === teamId ? 'blue' : currentGame?.sides.red === teamId ? 'red' : null
  const header = {
    title: `Game ${gameNumber} prep: ${teamName(draft.teamIds[0])} vs ${teamName(draft.teamIds[1])}`,
    gameNumber,
    matchDetails: scoreboardDetails(draft).join(', '),
    scoreBefore,
    side: !isPlanned && sideName ? { teamId, side: sideName } : null,
    advisedTeam: { teamId, name: teamName(teamId) },
    dataDate,
    dataDateLabel: isPlanned ? 'data up to' as const : 'data before' as const,
    burnedCount: plan.burned.size,
  }

  const bans = selectBanAdvice(plan, teamId).map(entry => ({
    championId: entry.championId,
    championName: championName(entry.championId),
    gapPoints: banGapPoints(entry.threatFromOpponent, entry.threatFromOwn),
    threatFromOpponent: entry.threatFromOpponent,
    threatFromOwn: entry.threatFromOwn,
    opponentPlayerName: likeliestHit(entry.opponentHits)?.playerName ?? null,
  }))
  const denial = selectDenialAdvice(plan, teamId).map(entry => ({
    championId: entry.championId,
    championName: championName(entry.championId),
    ownPlayerName: entry.ownPlayerName,
    ownProbability: entry.ownProbability,
    threatFromOpponent: entry.threatFromOpponent,
    opponentPlayerName: likeliestHit(entry.opponentHits)?.playerName ?? null,
  }))
  const banIds = new Set(bans.map(entry => entry.championId))
  const denialIds = new Set(denial.map(entry => entry.championId))
  const shareByPlayer = burnedSharesFor(plan)
  const playerAt = (id: string, role: Role) => plan.players.find(([team]) => team === id)?.[1].get(role) ?? null
  const lanePlayer = (player: ReturnType<typeof playerAt>): PrepSheetLanePlayer | null => {
    if (!player) return null
    const played = playedSet(player)
    return {
      playerId: player.playerId,
      playerName: player.playerName,
      substitute: !!player.substitute,
      limitedHistory: player.priorGames < 20,
      left: player.pool.credible.length,
      burnedShare: shareByPlayer.get(player.playerId) ?? 0,
      picks: player.likelihoods.slice(0, PLANNING_PICKS).map(entry => ({
        championId: entry.championId,
        championName: championName(entry.championId),
        probability: entry.probability,
        onBanList: banIds.has(entry.championId),
        onDenyList: denialIds.has(entry.championId),
        newToPlayer: !played.has(entry.championId),
      })),
    }
  }
  const lanes = ROLES.map(role => ({
    role,
    advised: lanePlayer(playerAt(teamId, role)),
    opponent: lanePlayer(playerAt(opponent, role)),
  }))

  const habits = buildHabits({
    tendencies: tendencies[opponent],
    teamId: opponent,
    teamName: teamName(opponent),
    burned: plan.burned,
    championName,
  })
  const burned = earlierGames.map(game => {
    const picksByTeam = picksByTeamInRoleOrder(game.picks, playerMap)
    return {
      gameNumber: game.gameNumber,
      winnerTeamId: isPlanned ? null : game.winnerTeamId,
      teams: draft.teamIds.map(id => ({
        teamId: id,
        teamName: teamName(id),
        picks: (picksByTeam.get(id) ?? []).map(pick => championName(pick.championId)),
      })),
    }
  })
  const footer = isPlanned
    ? `Forecasts and habits use data up to ${dataDate}.`
    : `Illustration: forecasts use player history before ${dataDate} with a model fitted on all games. Habits: series that started earlier.`
  const sections = projectSections({ header, bans, denial, lanes, habits, burned, footer, opponentName: teamName(opponent), teamName })
  const text = sections.map(section => [section.title, ...section.lines].filter(Boolean).join('\n')).join('\n\n')

  return { header, bans, denial, lanes, habits, burned, footer, sections, text }
}

function buildHabits({
  tendencies,
  teamId,
  teamName,
  burned,
  championName,
}: {
  tendencies: TeamTendencies | undefined
  teamId: string
  teamName: string
  burned: Set<string>
  championName: (id: string) => string
}): PrepSheetHabits {
  const mark = (entries: ChampionTendency[]): PrepSheetHabitChampion[] => entries.map(entry => ({
    ...entry,
    championName: championName(entry.championId),
    burned: burned.has(entry.championId),
  }))
  if (!tendencies) {
    return {
      teamId, teamName, status: 'none', message: 'No earlier team habits are available.', games: 0, dateLine: null,
      phase1Bans: [], phase2Bans: [], firstPicksWhenFirstGames: 0, firstPicksWhenFirst: [],
      firstPicksWhenSecondGames: 0, firstPicksWhenSecond: [], byGame: [],
    }
  }
  const status = tendencies.games < 5 ? 'few' : 'available'
  const byGame = tendencies.byGame.map(bucket => {
    const label = bucket.game === '3-5' ? 'Games 3–5' : `Game ${bucket.game}`
    const shortLabel = bucket.game === '3-5' ? '3–5' : String(bucket.game)
    return {
      game: bucket.game,
      label,
      games: bucket.games,
      message: bucket.games === 0 ? `No earlier games ${shortLabel}.` : null,
      bans: mark(bucket.bans),
      firstPicks: mark(bucket.firstPicks),
      newPicks: { ...bucket.newPicks },
    }
  })
  return {
    teamId,
    teamName,
    status,
    message: status === 'few' ? 'Too few earlier games to show habits.' : null,
    games: tendencies.games,
    dateLine: gamesWithDateRangeText(tendencies.games, tendencies.from, tendencies.to),
    phase1Bans: mark(tendencies.phase1Bans),
    phase2Bans: mark(tendencies.phase2Bans),
    firstPicksWhenFirstGames: tendencies.firstPicks.whenFirst.games,
    firstPicksWhenFirst: mark(tendencies.firstPicks.whenFirst.champions),
    firstPicksWhenSecondGames: tendencies.firstPicks.whenSecond.games,
    firstPicksWhenSecond: mark(tendencies.firstPicks.whenSecond.champions),
    byGame,
  }
}

function projectSections({ header, bans, denial, lanes, habits, burned, footer, opponentName, teamName }: {
  header: PrepSheetContent['header']
  bans: PrepSheetContent['bans']
  denial: PrepSheetContent['denial']
  lanes: PrepSheetContent['lanes']
  habits: PrepSheetHabits
  burned: PrepSheetContent['burned']
  footer: string
  opponentName: string
  teamName: (id: string) => string
}): PrepSheetBlock[] {
  const details = [header.matchDetails]
  if (header.scoreBefore) details.push(`series ${header.scoreBefore.first}–${header.scoreBefore.second}`)
  if (header.side) details.push(`${teamName(header.side.teamId)} ${header.side.side} side`)
  details.push(`advice for ${header.advisedTeam.name}`, `${header.dataDateLabel} ${header.dataDate}`)
  const burnedSummary = header.burnedCount === 0
    ? 'No champions burned yet.'
    : header.gameNumber > 1
      ? `${header.burnedCount} champions burned in games 1–${header.gameNumber - 1}`
      : `${header.burnedCount} champions burned yet`
  const banLines = bans.map(entry => `${entry.championName} +${entry.gapPoints} points: ${opponentChanceText(opponentName, pctText(entry.threatFromOpponent), entry.opponentPlayerName)} vs ${header.advisedTeam.name} ${pctText(entry.threatFromOwn)}`)
  const denialLines = denial.map(entry => `${entry.championName}: ${entry.ownPlayerName} ${pctText(entry.ownProbability)}, denies ${opponentChanceText(opponentName, pctText(entry.threatFromOpponent), entry.opponentPlayerName)}`)
  const laneLines = lanes.flatMap(lane => [
    capitalise(lane.role),
    formatLanePlayer(lane.advised, header.advisedTeam.name),
    formatLanePlayer(lane.opponent, opponentName),
  ])
  const habitLines = habits.status === 'none' || habits.status === 'few'
    ? [habits.message ?? '']
    : [
      habits.dateLine ?? `${habits.games} games`,
      ...habits.byGame.map(bucket => bucket.message ?? `${bucket.label} (${bucket.games} games): bans ${formatHabitList(bucket.bans, bucket.games)}; first picks ${formatHabitList(bucket.firstPicks, bucket.games)}; new picks ${bucket.newPicks.count} of ${bucket.newPicks.of}`),
      `Phase 1 bans (${habits.games} games): ${formatHabitList(habits.phase1Bans, habits.games)}`,
      `Phase 2 bans (${habits.games} games): ${formatHabitList(habits.phase2Bans, habits.games)}`,
      `First pick when acting first (${habits.firstPicksWhenFirstGames} games): ${formatHabitList(habits.firstPicksWhenFirst, habits.firstPicksWhenFirstGames)}`,
      `First pick when acting second (${habits.firstPicksWhenSecondGames} games): ${formatHabitList(habits.firstPicksWhenSecond, habits.firstPicksWhenSecondGames)}`,
    ]
  const burnedLines = burned.length === 0
    ? ['No champions burned yet.']
    : burned.map(game => `Game ${game.gameNumber}${game.winnerTeamId ? `, won by ${teamName(game.winnerTeamId)}` : ''}: ${game.teams.map(team => `${team.teamName}: ${team.picks.length > 0 ? team.picks.join(', ') : 'no picks recorded'}`).join('; ')}`)
  return [
    { id: 'header', title: header.title, lines: [details.filter(Boolean).join(' · '), burnedSummary] },
    { id: 'bans', title: `Bans to consider for ${header.advisedTeam.name}`, lines: banLines.length ? banLines : ['No ban stands out.'] },
    { id: 'denial', title: 'Picks that also deny', lines: denialLines.length ? denialLines : ['No denial picks are available.'] },
    { id: 'lanes', title: 'Lane by lane', lines: laneLines },
    { id: 'habits', title: `${habits.teamName} habits`, lines: habitLines },
    { id: 'burned', title: 'Burned so far', lines: burnedLines },
    { id: 'footer', title: '', lines: [footer] },
  ]
}

function formatLanePlayer(player: PrepSheetLanePlayer | null, teamName: string): string {
  if (!player) return `${teamName}: no player in this role.`
  const flags = [
    ...(player.substitute ? ['substitute'] : []),
    ...(player.limitedHistory ? ['limited history'] : []),
  ]
  const picks = player.picks.map(pick => {
    const tags = [
      ...(pick.onBanList ? ['ban list'] : []),
      ...(pick.onDenyList ? ['deny list'] : []),
      ...(pick.newToPlayer ? ['never picked by this player before'] : []),
    ]
    return `${pick.championName} ${pctText(pick.probability)}${tags.length ? ` (${tags.join(', ')})` : ''}`
  })
  return `${teamName}, ${player.playerName}${flags.length ? ` (${flags.join(', ')})` : ''}: ${player.left} left, ${Math.round(player.burnedShare * 100)}% of usual picks burned. ${picks.length ? picks.join(', ') : 'no available forecasts'}`
}

function formatHabitList(entries: PrepSheetHabitChampion[], games: number): string {
  return entries.length > 0
    ? entries.map(entry => `${entry.championName} ${entry.count} of ${games}${entry.burned ? ' (burned)' : ''}`).join(', ')
    : '—'
}