import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playerRolesAsOf, type PlayerRoleObservation } from './roleHistory.ts'

test('playerRolesAsOf uses only earlier series and keeps first-observed role on ties', () => {
  const observations: PlayerRoleObservation[] = [
    { playerId: 'changing', role: 'top', scheduledStart: '2025-02-01' },
    { playerId: 'changing', role: 'mid', scheduledStart: '2025-01-01' },
    { playerId: 'changing', role: 'top', scheduledStart: '2025-03-01' },
    { playerId: 'changing', role: 'support', scheduledStart: '2026-01-01' },
    { playerId: 'simultaneous', role: 'jungle', scheduledStart: '2026-02-01' },
  ]

  assert.equal(playerRolesAsOf(observations, '2025-03-01').get('changing'), 'mid')
  assert.equal(playerRolesAsOf(observations, '2026-01-01').get('changing'), 'top')
  assert.equal(playerRolesAsOf(observations, '2026-01-01').has('new'), false)
  assert.equal(playerRolesAsOf(observations, '2026-02-01').has('simultaneous'), false)
})