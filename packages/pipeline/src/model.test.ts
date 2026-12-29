import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluatePickScorers, rolePopularityPickScorer } from '@fearless-board/shared'
import { buildPickExamples, trainAndEvaluate } from './model.ts'
import type { PickRow, Role, SeriesDraft, PlayerRoleObservation } from '@fearless-board/shared'

const scheduledStart = '2026-02-01T12:00:00Z'

const pick = (championId: string) => ({
  teamId: 'tA',
  playerId: 'p1',
  playerName: 'Player One',
  championId,
})

const draft = (seriesId: string, gameOneChampion: string, gameTwoChampion: string): SeriesDraft => ({
  seriesId,
  event: 'Test event',
  stage: 'Test stage',
  scheduledStart,
  teamIds: ['tA', 'tB'],
  games: [
    {
      gameId: `${seriesId}-1`,
      gameNumber: 1,
      patch: null,
      sides: { blue: 'tA', red: 'tB' },
      winnerTeamId: null,
      actions: [],
      picks: [pick(gameOneChampion)],
    },
    {
      gameId: `${seriesId}-2`,
      gameNumber: 2,
      patch: null,
      sides: { blue: 'tB', red: 'tA' },
      winnerTeamId: null,
      actions: [],
      picks: [pick(gameTwoChampion)],
    },
  ],
})

test('games-played evaluation uses the originating series when start times match', () => {
  const allPicks: PickRow[] = []
  for (let index = 0; index < 80; index++) {
    allPicks.push({
      scheduledStart: `2025-12-${String(index % 28 + 1).padStart(2, '0')}T12:00:00Z`,
      seriesId: `history-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'p1',
      championId: `historic-${index}`,
      won: true,
    })
  }
  for (let index = 0; index < 10; index++) {
    allPicks.push({
      scheduledStart: `2025-11-${String(index + 1).padStart(2, '0')}T12:00:00Z`,
      seriesId: `target-history-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'p1',
      championId: 'target',
      won: true,
    })
  }
  for (let index = 0; index < 5; index++) {
    allPicks.push({
      scheduledStart: `2025-10-${String(index + 1).padStart(2, '0')}T12:00:00Z`,
      seriesId: `other-history-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'p1',
      championId: 'other',
      won: true,
    })
  }

  const result = trainAndEvaluate(
    [draft('first', 'target', 'other'), draft('second', 'other', 'target')],
    allPicks,
    new Map([['p1', 'mid' as Role]]),
    '2026-01-01',
  )
  const laterGames = result.modelGroups.find(group => group.name === 'games 2+')

  assert.ok(laterGames)
  assert.equal(laterGames.picks, 2)
  assert.equal(laterGames.gamesPlayed.top1, 100)
})

test('role popularity features exclude picks on and after the series date', () => {
  const seriesDate = '2026-01-01T12:00:00Z'
  const allPicks: PickRow[] = Array.from({ length: 80 }, (_, index) => ({
    scheduledStart: '2025-12-01T12:00:00Z',
    seriesId: `history-${index}`,
    gameNumber: 1,
    teamId: 'tA',
    playerId: 'history-player',
    championId: `champion-${index}`,
    won: true,
  }))
  for (let index = 0; index < 2; index++) {
    allPicks.push({
      scheduledStart: '2025-12-15T12:00:00Z',
      seriesId: `prior-extra-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'history-player',
      championId: 'champion-1',
      won: true,
    })
  }
  for (let index = 0; index < 100; index++) {
    allPicks.push({
      scheduledStart: seriesDate,
      seriesId: `same-time-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'same-time-player',
      championId: 'champion-0',
      won: true,
    }, {
      scheduledStart: '2026-01-02T12:00:00Z',
      seriesId: `future-${index}`,
      gameNumber: 1,
      teamId: 'tA',
      playerId: 'future-player',
      championId: 'champion-0',
      won: true,
    })
  }
  allPicks.push({
    scheduledStart: seriesDate,
    seriesId: 'target',
    gameNumber: 1,
    teamId: 'tA',
    playerId: 'p1',
    championId: 'champion-1',
    won: true,
  })

  const target: SeriesDraft = {
    seriesId: 'target',
    event: 'Test event',
    stage: 'Test stage',
    scheduledStart: seriesDate,
    teamIds: ['tA', 'tB'],
    games: [{
      gameId: 'target-1',
      gameNumber: 1,
      patch: null,
      sides: { blue: 'tA', red: 'tB' },
      winnerTeamId: null,
      actions: [],
      picks: [pick('champion-1')],
    }],
  }
  const roles = new Map<string, Role | null>([
    ['history-player', 'mid'],
    ['same-time-player', 'mid'],
    ['future-player', 'mid'],
    ['p1', 'mid'],
  ])
  const { examples } = buildPickExamples([target], allPicks, roles)

  assert.equal(examples.length, 1)
  const ranking = evaluatePickScorers(examples, [rolePopularityPickScorer()])
  assert.equal(ranking.scorers[0].hits.top1, 1)
})

test('pick examples use the player role from strictly earlier games', () => {
  const allPicks: PickRow[] = Array.from({ length: 80 }, (_, index) => ({
    scheduledStart: '2024-12-01T12:00:00Z',
    seriesId: `history-${index}`,
    gameNumber: 1,
    teamId: 'tA',
    playerId: 'history-player',
    championId: `historic-${index}`,
    won: true,
  }))
  const roleHistory: PlayerRoleObservation[] = [
    { playerId: 'p1', role: 'mid', scheduledStart: '2025-01-01T00:00:00Z' },
    { playerId: 'p1', role: 'top', scheduledStart: '2025-12-01T00:00:00Z' },
    { playerId: 'p1', role: 'top', scheduledStart: '2026-01-01T00:00:00Z' },
  ]
  const early = { ...draft('early', 'historic-0', 'historic-1'), scheduledStart: '2025-12-01T00:00:00Z' }
  const late = { ...draft('late', 'historic-2', 'historic-3'), scheduledStart: '2026-02-01T00:00:00Z' }

  const { examples } = buildPickExamples([early, late], allPicks, roleHistory)

  assert.deepEqual(examples.filter(record => record.seriesId === 'early').map(record => record.example.role), ['mid', 'mid'])
  assert.deepEqual(examples.filter(record => record.seriesId === 'late').map(record => record.example.role), ['top', 'top'])
})