import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trainAndEvaluate } from './model.ts'
import type { PickRow, Role, SeriesDraft } from '@fearless-board/shared'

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