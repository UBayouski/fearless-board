import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildPlannedSeries,
  burnedChampions,
  gamePlan,
  lineupBefore,
  roleContextAsOf,
  type DraftAction,
  type GameDraft,
  type PickModel,
  type PickRow,
  type PlannedSeriesInput,
  type PlayerPick,
  type Role,
} from './index.ts'

const teamIds: [string, string] = ['tA', 'tB']
const playerIds = ['a-top', 'a-jungle', 'a-mid', 'a-bot', 'a-support', 'b-top', 'b-jungle', 'b-mid', 'b-bot', 'b-support']
const roles: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']
const playerRole = new Map<string, Role | null>(playerIds.map((id, index) => [id, roles[index % 5]]))
for (let gameNumber = 1; gameNumber <= 5; gameNumber++) {
  playerIds.forEach((id, index) => playerRole.set(`played-${gameNumber}-${id}`, roles[index % 5]))
}
const playerNames = Object.fromEntries(playerIds.map(id => [id, `Name ${id}`]))

function pickRow(scheduledStart: string, championId: string, playerId = 'historic'): PickRow {
  return { scheduledStart, seriesId: `s-${scheduledStart}`, gameNumber: 1, teamId: 'old-team', playerId, championId, won: true }
}

const historicPicks = Array.from({ length: 80 }, (_, i) => pickRow('2025-02-01T00:00:00Z', `historic-${i}`))

function plannedInput(overrides: Partial<PlannedSeriesInput> = {}): PlannedSeriesInput {
  return {
    teamIds,
    playerIds,
    asOf: '2025-03-01T00:00:00Z',
    seriesLength: 3,
    playedGames: [],
    picks: historicPicks,
    playerRole: new Map([['historic', 'top'], ...playerRole]),
    playerNames,
    ...overrides,
  }
}

function completedGame(gameNumber: number): { actions: DraftAction[]; picks: PlayerPick[] } {
  const picks = playerIds.map((playerId, index) => ({
    teamId: index < 5 ? teamIds[0] : teamIds[1],
    playerId: `played-${gameNumber}-${playerId}`,
    playerName: `Played ${playerNames[playerId]}`,
    championId: `game-${gameNumber}-${playerId}`,
  }))
  const bans = Array.from({ length: 10 }, (_, index): DraftAction => ({
    order: index + 1,
    type: 'ban',
    teamId: teamIds[index % 2],
    championId: `ban-${gameNumber}-${index}`,
  }))
  const pickActions = picks.map((pick, index): DraftAction => ({
    order: index + 11,
    type: 'pick',
    teamId: pick.teamId,
    championId: pick.championId,
  }))
  return { actions: [...bans, ...pickActions], picks }
}

const zeroModel: PickModel = {
  weights: [0, 0, 0, 0],
  mean: [0, 0, 0, 0],
  sd: [1, 1, 1, 1],
  meanLogLikelihood: 0,
  iterations: 0,
}

test('roleContextAsOf excludes same-day and future picks and keeps the 45-day boundary', () => {
  const picks = [
    ...historicPicks,
    pickRow('2025-01-15T00:00:00Z', 'historic-80'),
    pickRow('2025-01-14T23:59:59Z', 'historic-0'),
    pickRow('2025-03-01T00:00:00Z', 'same-day'),
    pickRow('2025-03-02T00:00:00Z', 'future'),
  ]
  const context = roleContextAsOf(picks, new Map([['historic', 'top']]), '2025-03-01T00:00:00Z')

  assert.equal(context.championsSeen.length, 81)
  assert.equal(context.championsSeen.includes('same-day'), false)
  assert.equal(context.championsSeen.includes('future'), false)
  assert.equal(context.roleCounts.top.totalAll, 82)
  assert.equal(context.roleCounts.top.total45, 81)
  assert.deepEqual(context.roleCounts.top.champions['historic-0'], [1, 2])
  assert.deepEqual(context.roleCounts.top.champions['historic-80'], [1, 1])
  assert.deepEqual(context.roleCounts.jungle, { total45: 0, totalAll: 0, champions: {} })
})

test('roleContextAsOf retains seen champions but omits role counts below 80 champions', () => {
  const context = roleContextAsOf(historicPicks.slice(0, 79), new Map([['historic', 'top']]), '2025-03-01T00:00:00Z')

  assert.equal(context.championsSeen.length, 79)
  assert.deepEqual(context.roleCounts, {})
})

test('lineupBefore uses the selected roster only for an empty game 1', () => {
  const draft = buildPlannedSeries(plannedInput())
  const lineup = lineupBefore(draft, 1).lineup

  assert.deepEqual(lineup.tA.map(player => player.playerId), playerIds.slice(0, 5))
  assert.deepEqual(lineup.tA.map(player => player.playerName), playerIds.slice(0, 5).map(id => playerNames[id]))
  assert.deepEqual(lineup.tB.map(player => player.playerId), playerIds.slice(5))

  const legacyDraft = { ...draft, roster: undefined, playerNames: undefined }
  assert.deepEqual(lineupBefore(legacyDraft, 1).lineup, { tA: [], tB: [] })
})

test('planned games burn picks but not bans, and gamePlan works before and after game 1', () => {
  const firstGame = buildPlannedSeries(plannedInput())
  const firstPlan = gamePlan(firstGame, 1, historicPicks, zeroModel, playerRole)
  assert.deepEqual([...firstPlan.burned], [])
  assert.equal(firstPlan.lineup.tA[0].playerName, playerNames[playerIds[0]])

  const played = completedGame(1)
  const secondGame = buildPlannedSeries(plannedInput({ playedGames: [played] }))
  assert.equal(secondGame.games.length, 2)
  assert.equal(secondGame.games[1].picks.length, 0)
  const burned = burnedChampions(secondGame.games, 2)
  assert.deepEqual([...burned].sort(), played.picks.map(pick => pick.championId).sort())
  assert.equal([...burned].some(championId => championId.startsWith('ban-')), false)

  const secondPlan = gamePlan(secondGame, 2, historicPicks, zeroModel, playerRole)
  assert.deepEqual([...secondPlan.burned].sort(), played.picks.map(pick => pick.championId).sort())
  assert.equal(secondPlan.availableChampions.size, 80)
  assert.deepEqual(secondPlan.lineup.tA.map(player => player.playerId), played.picks.slice(0, 5).map(pick => pick.playerId))
})

test('a completed planned series does not append another empty game', () => {
  const games = [completedGame(1), completedGame(2), completedGame(3)]
  const draft = buildPlannedSeries(plannedInput({ playedGames: games }))

  assert.equal(draft.games.length, 3)
  assert.deepEqual(draft.games.map(game => game.gameNumber), [1, 2, 3])
  assert.equal(draft.games.every(game => game.picks.length === 10 && game.actions.length === 20), true)
})

test('lineupBefore preserves a played game lineup instead of replacing it with the roster', () => {
  const played = completedGame(1)
  const draft = buildPlannedSeries(plannedInput({ playedGames: [played] }))
  const lineup = lineupBefore(draft, 2).lineup

  assert.deepEqual(lineup.tA.map(player => player.playerId), played.picks.slice(0, 5).map(pick => pick.playerId))
  assert.deepEqual(lineup.tA.map(player => player.playerName), played.picks.slice(0, 5).map(pick => pick.playerName))
})

test('planned series games use the selected team sides', () => {
  const draft = buildPlannedSeries(plannedInput())
  assert.deepEqual(draft.games[0].sides, { blue: teamIds[0], red: teamIds[1] })
})

test('an empty planned game has no picks or actions', () => {
  const draft = buildPlannedSeries(plannedInput())
  const game: GameDraft = draft.games[0]
  assert.deepEqual(game.actions, [])
  assert.deepEqual(game.picks, [])
})