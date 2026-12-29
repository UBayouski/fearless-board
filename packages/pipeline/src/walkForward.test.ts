import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitWalkForwardMonth } from './walkForward.ts'

test('monthly walk-forward training excludes same-month and future picks', () => {
  const records = [
    { id: 'previous', seriesDate: '2025-12-31T23:59:59Z', gameNumber: 3 },
    { id: 'month-game-1', seriesDate: '2026-01-01T00:00:00Z', gameNumber: 1 },
    { id: 'month-game-2', seriesDate: '2026-01-15T12:00:00Z', gameNumber: 2 },
    { id: 'next-month', seriesDate: '2026-02-01T00:00:00Z', gameNumber: 2 },
  ]

  const split = splitWalkForwardMonth(records, '2026-01')

  assert.deepEqual(split.training.map(record => record.id), ['previous'])
  assert.deepEqual(split.evaluation.map(record => record.id), ['month-game-2'])
})