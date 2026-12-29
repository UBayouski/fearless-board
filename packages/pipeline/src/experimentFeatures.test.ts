import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PickRow, SeriesDraft } from '@fearless-board/shared'
import { addExperimentFeatures } from './experimentFeatures.ts'
import type { PickExampleRecord } from './model.ts'

const pickRow = (date: string, gameNumber: number, championId: string): PickRow => ({
  scheduledStart: date,
  seriesId: `s-${date}`,
  gameNumber,
  teamId: 't1',
  playerId: 'p1',
  championId,
  won: true,
})

test('experimental histories use strict cutoffs, game-level presence and last-20 ordering', () => {
  const date = '2025-04-01T00:00:00Z'
  const picks: PickRow[] = [pickRow('2025-01-01T00:00:00Z', 1, 'team-fav')]
  for (let index = 0; index < 21; index++) {
    const day = String(index + 1).padStart(2, '0')
    const championId = index === 0 ? 'older-only' : index < 3 ? 'player-fav' : 'other'
    picks.push(pickRow(`2025-03-${day}T00:00:00Z`, 1, championId))
  }
  picks.push(pickRow(date, 1, 'same-day'))

  const history: SeriesDraft = {
    seriesId: 'history',
    event: 'Test',
    stage: 'Test',
    scheduledStart: '2025-03-31T12:00:00Z',
    teamIds: ['t1', 't2'],
    games: [{
      gameId: 'history-1',
      gameNumber: 1,
      patch: null,
      sides: { blue: 't1', red: 't2' },
      winnerTeamId: null,
      actions: [{ order: 1, type: 'ban', teamId: 't1', championId: 'pro-fav' }],
      picks: [{ teamId: 't1', playerId: 'p2', playerName: 'Player Two', championId: 'pro-fav' }],
    }],
  }
  const boundaryHistory: SeriesDraft = {
    ...history,
    seriesId: 'boundary',
    scheduledStart: '2025-03-18T00:00:00Z',
    games: [{
      ...history.games[0],
      gameId: 'boundary-1',
      actions: [],
      picks: [{ teamId: 't1', playerId: 'p2', playerName: 'Player Two', championId: 'boundary-pro' }],
    }],
  }
  const oldHistory = {
    ...boundaryHistory,
    seriesId: 'old',
    scheduledStart: '2025-03-17T23:59:59Z',
    games: [{
      ...boundaryHistory.games[0],
      gameId: 'old-1',
      picks: [{ teamId: 't1', playerId: 'p2', playerName: 'Player Two', championId: 'old-pro' }],
    }],
  }
  const record: PickExampleRecord = {
    seriesId: 'target',
    seriesDate: date,
    gameNumber: 2,
    priorGames: 21,
    teamId: 't1',
    example: {
      playerId: 'p1',
      role: 'mid',
      seriesDate: date,
      actualChampionId: 'team-fav',
      candidates: ['team-fav', 'player-fav', 'older-only', 'pro-fav', 'boundary-pro', 'old-pro', 'same-day'].map(championId => ({
        championId,
        features: { recentGames: 0, played: 0, roleMeta: 0, roleAllTime: 0 },
      })),
    },
  }

  const [result] = addExperimentFeatures([record], picks, [history, boundaryHistory, oldHistory])
  const feature = (championId: string, key: 'teamComfort' | 'recentProPresence' | 'playerRecentShare') =>
    result.example.candidates.find(candidate => candidate.championId === championId)!.features[key]!

  assert.equal(feature('team-fav', 'teamComfort'), Math.log(1.5 / 62))
  assert.equal(feature('same-day', 'teamComfort'), Math.log(0.5 / 62))
  assert.equal(feature('player-fav', 'playerRecentShare'), Math.log(2.5 / 60))
  assert.equal(feature('older-only', 'playerRecentShare'), Math.log(0.5 / 60))
  assert.equal(feature('pro-fav', 'recentProPresence'), Math.log(1.5 / 42))
  assert.equal(feature('boundary-pro', 'recentProPresence'), Math.log(1.5 / 42))
  assert.equal(feature('old-pro', 'recentProPresence'), Math.log(0.5 / 42))
})