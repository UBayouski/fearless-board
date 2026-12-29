import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backtestLeverage, backtestLiveDraft, type DraftAction, type PickRow, type SeriesDraft, type Role, type PickModel } from './index.ts'

const action = (order: number, type: DraftAction['type'], teamId: string, championId: string): DraftAction => ({
  order,
  type,
  teamId,
  championId,
})


// ── 2b: backtestLeverage tests ─────────────────────────────────────────

test('backtestLeverage: throws when player with role has empty likelihoods', () => {
  // Create a series where championsSeen is empty, so allChampionIds is empty,
  // so pickFeatures returns empty candidates, so pickLikelihoods returns empty
  const draft: SeriesDraft = {
    seriesId: 's1',
    event: 'Test',
    stage: 'Test',
    scheduledStart: '2026-02-01',
    teamIds: ['tA', 'tB'],
    games: [
      {
        gameId: 'g1',
        gameNumber: 1,
        patch: null,
        sides: { blue: 'tA', red: 'tB' },
        winnerTeamId: 'tA',
        actions: [action(1, 'ban', 'tA', 'c1')],
        picks: [
          { teamId: 'tA', playerId: 'p1', playerName: 'Player1', championId: 'c2' },
          { teamId: 'tA', playerId: 'p2', playerName: 'Player2', championId: 'c3' },
          { teamId: 'tA', playerId: 'p3', playerName: 'Player3', championId: 'c4' },
          { teamId: 'tA', playerId: 'p4', playerName: 'Player4', championId: 'c5' },
          { teamId: 'tA', playerId: 'p5', playerName: 'Player5', championId: 'c6' },
          { teamId: 'tB', playerId: 'p6', playerName: 'Player6', championId: 'c7' },
          { teamId: 'tB', playerId: 'p7', playerName: 'Player7', championId: 'c8' },
          { teamId: 'tB', playerId: 'p8', playerName: 'Player8', championId: 'c9' },
          { teamId: 'tB', playerId: 'p9', playerName: 'Player9', championId: 'c10' },
          { teamId: 'tB', playerId: 'p10', playerName: 'Player10', championId: 'c11' },
        ],
      },
    ],
    roleCounts: {
      mid: { total45: 100, totalAll: 500, champions: { c1: [10, 50] as [number, number] } },
      top: { total45: 100, totalAll: 500, champions: { c1: [10, 50] as [number, number] } },
      jungle: { total45: 100, totalAll: 500, champions: { c1: [10, 50] as [number, number] } },
      bot: { total45: 100, totalAll: 500, champions: { c1: [10, 50] as [number, number] } },
      support: { total45: 100, totalAll: 500, champions: { c1: [10, 50] as [number, number] } },
    },
    championsSeen: [], // empty → allChampionIds empty → pickFeatures returns [] → pickLikelihoods returns []
  }

  const picks: PickRow[] = []
  const model: PickModel = { weights: [0, 0, 0, 0], mean: [0, 0, 0, 0], sd: [1, 1, 1, 1], meanLogLikelihood: 0, iterations: 0 }
  const playerRole = new Map<string, Role | null>()
  playerRole.set('p1', 'mid')
  playerRole.set('p2', 'top')
  playerRole.set('p3', 'jungle')
  playerRole.set('p4', 'bot')
  playerRole.set('p5', 'support')
  playerRole.set('p6', 'top')
  playerRole.set('p7', 'jungle')
  playerRole.set('p8', 'mid')
  playerRole.set('p9', 'bot')
  playerRole.set('p10', 'support')

  assert.throws(
    () => backtestLeverage([draft], picks, model, playerRole),
    /empty likelihoods/,
  )
})

test('backtestLeverage: throws when series missing roleCounts', () => {
  const draft: SeriesDraft = {
    seriesId: 's1',
    event: 'Test',
    stage: 'Test',
    scheduledStart: '2026-02-01',
    teamIds: ['tA', 'tB'],
    games: [
      {
        gameId: 'g1',
        gameNumber: 1,
        patch: null,
        sides: { blue: 'tA', red: 'tB' },
        winnerTeamId: 'tA',
        actions: [action(1, 'ban', 'tA', 'c1')],
        picks: [
          { teamId: 'tA', playerId: 'p1', playerName: 'Player1', championId: 'c2' },
          { teamId: 'tA', playerId: 'p2', playerName: 'Player2', championId: 'c3' },
          { teamId: 'tA', playerId: 'p3', playerName: 'Player3', championId: 'c4' },
          { teamId: 'tA', playerId: 'p4', playerName: 'Player4', championId: 'c5' },
          { teamId: 'tA', playerId: 'p5', playerName: 'Player5', championId: 'c6' },
          { teamId: 'tB', playerId: 'p6', playerName: 'Player6', championId: 'c7' },
          { teamId: 'tB', playerId: 'p7', playerName: 'Player7', championId: 'c8' },
          { teamId: 'tB', playerId: 'p8', playerName: 'Player8', championId: 'c9' },
          { teamId: 'tB', playerId: 'p9', playerName: 'Player9', championId: 'c10' },
          { teamId: 'tB', playerId: 'p10', playerName: 'Player10', championId: 'c11' },
        ],
      },
    ],
    // roleCounts intentionally missing
  }

  const picks: PickRow[] = []
  const model: PickModel = { weights: [0, 0, 0, 0], mean: [0, 0, 0, 0], sd: [1, 1, 1, 1], meanLogLikelihood: 0, iterations: 0 }
  const playerRole = new Map<string, Role | null>()
  for (const pid of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']) {
    playerRole.set(pid, 'mid')
  }

  assert.throws(
    () => backtestLeverage([draft], picks, model, playerRole),
    /missing roleCounts/,
  )
})

test('backtestLiveDraft: second-phase ban excludes players who already picked', () => {
  const firstTeam = 'tA'
  const secondTeam = 'tB'
  const alternatives = ['alt1', 'alt2', 'alt3', 'alt4', 'alt5']
  const target = 'target'
  const earlierPicks = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']
  const laterPicks = ['d7', 'd8', 'd9', 'd10']
  const earlyBans = ['ban1', 'ban2', 'ban3', 'ban4', 'ban5', 'ban6']
  const championsSeen = [...alternatives, target, ...earlierPicks, ...laterPicks, ...earlyBans]
  const teamPlayers = {
    tA: [
      { playerId: 'aTop', playerName: 'A Top', role: 'top' as const, championId: 'd1' },
      { playerId: 'aJungle', playerName: 'A Jungle', role: 'jungle' as const, championId: 'd4' },
      { playerId: 'aMid', playerName: 'A Mid', role: 'mid' as const, championId: 'd5' },
      { playerId: 'aBot', playerName: 'A Bot', role: 'bot' as const, championId: 'd7' },
      { playerId: 'aSupport', playerName: 'A Support', role: 'support' as const, championId: 'd8' },
    ],
    tB: [
      { playerId: 'bTop', playerName: 'B Top', role: 'top' as const, championId: 'd9' },
      { playerId: 'bJungle', playerName: 'B Jungle', role: 'jungle' as const, championId: 'd3' },
      { playerId: 'bMid', playerName: 'B Mid', role: 'mid' as const, championId: 'd6' },
      { playerId: 'bBot', playerName: 'B Bot', role: 'bot' as const, championId: 'd10' },
      { playerId: 'bSupport', playerName: 'B Support', role: 'support' as const, championId: 'd2' },
    ],
  }
  const picksForGame = [...teamPlayers.tA, ...teamPlayers.tB].map(({ playerId, playerName, championId }, index) => ({
    teamId: index < 5 ? firstTeam : secondTeam,
    playerId,
    playerName,
    championId,
  }))
  const actions: DraftAction[] = [
    ...earlyBans.map((championId, index) => action(index + 1, 'ban', firstTeam, championId)),
    action(7, 'pick', firstTeam, 'd1'),
    action(8, 'pick', secondTeam, 'd2'),
    action(9, 'pick', secondTeam, 'd3'),
    action(10, 'pick', firstTeam, 'd4'),
    action(11, 'pick', firstTeam, 'd5'),
    action(12, 'pick', secondTeam, 'd6'),
    action(13, 'ban', secondTeam, target),
  ]
  const draft: SeriesDraft = {
    seriesId: 'second-phase-ban-test',
    event: 'Test',
    stage: 'Test',
    scheduledStart: '2026-02-01',
    teamIds: [firstTeam, secondTeam],
    games: [{
      gameId: 'g1',
      gameNumber: 1,
      patch: null,
      sides: { blue: firstTeam, red: secondTeam },
      winnerTeamId: firstTeam,
      actions,
      picks: picksForGame,
    }],
    roleCounts: Object.fromEntries((['top', 'jungle', 'mid', 'bot', 'support'] as const).map(role => [
      role,
      { total45: 100, totalAll: 500, champions: Object.fromEntries(championsSeen.map(championId => [championId, [1, 1]])) },
    ])),
    championsSeen,
  }
  const picks: PickRow[] = []
  for (const championId of alternatives) {
    for (let gameNumber = 0; gameNumber < 10; gameNumber++) {
      picks.push({
        scheduledStart: '2026-01-01',
        seriesId: 'history',
        gameNumber,
        teamId: firstTeam,
        playerId: 'aTop',
        championId,
        won: false,
      })
    }
  }
  picks.push({
    scheduledStart: '2026-01-01',
    seriesId: 'history',
    gameNumber: 1,
    teamId: firstTeam,
    playerId: 'aSupport',
    championId: target,
    won: false,
  })
  const model: PickModel = { weights: [1, 0, 0, 0], mean: [0, 0, 0, 0], sd: [1, 1, 1, 1], meanLogLikelihood: 0, iterations: 0 }
  const playerRole = new Map<string, Role | null>([
    ...teamPlayers.tA.map(({ playerId, role }) => [playerId, role] as const),
    ...teamPlayers.tB.map(({ playerId, role }) => [playerId, role] as const),
  ])

  const result = backtestLiveDraft([draft], picks, model, playerRole)

  assert.equal(result.secondPhaseBans.all.bans, 1)
  assert.equal(result.secondPhaseBans.all.leverageTop5, 100)
})
