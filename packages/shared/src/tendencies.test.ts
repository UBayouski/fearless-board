import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DRAFT_ORDER, teamTendencies, type DraftAction, type GameDraft, type SeriesDraft } from './index.ts'

const TEAMS = ['tA', 'tB'] as const

function makeGame(
  gameNumber: number,
  firstTeamId: string,
  options: { champions?: Record<number, string>; playerIds?: Record<number, string> } = {},
): GameDraft {
  const secondTeamId = TEAMS.find(id => id !== firstTeamId) ?? 'tY'
  const pickCounts = new Map<string, number>()
  const actions: DraftAction[] = DRAFT_ORDER.map((slot, index) => {
    const [order, type] = slot.split('-') as ['1' | '2', 'b' | 'p']
    const teamId = order === '1' ? firstTeamId : secondTeamId
    return {
      order: index + 1,
      type: type === 'b' ? 'ban' : 'pick',
      teamId,
      championId: options.champions?.[index + 1] ?? `g${gameNumber}-c${index + 1}`,
    }
  })
  const picks = actions.filter(action => action.type === 'pick').map(action => {
    const playerNumber = (pickCounts.get(action.teamId) ?? 0) + 1
    pickCounts.set(action.teamId, playerNumber)
    return {
      teamId: action.teamId,
      playerId: options.playerIds?.[action.order] ?? `${action.teamId}-p${playerNumber}`,
      playerName: `Player ${action.teamId} ${playerNumber}`,
      championId: action.championId,
    }
  })
  return {
    gameId: `g${gameNumber}`,
    gameNumber,
    patch: null,
    sides: { blue: TEAMS.includes(firstTeamId as typeof TEAMS[number]) ? TEAMS.find(id => id !== firstTeamId)! : 'tA', red: firstTeamId },
    winnerTeamId: null,
    actions,
    picks,
  }
}

function makeSeries(
  seriesId: string,
  scheduledStart: string,
  games: GameDraft[],
  teamIds: [string, string] = [...TEAMS],
): SeriesDraft {
  return { seriesId, event: 'Test', stage: 'Test', scheduledStart, teamIds, games }
}

test('teamTendencies excludes same-date and later series at the explicit cutoff', () => {
  const drafts = [
    makeSeries('earlier', '2025-12-31', [makeGame(1, 'tA')]),
    makeSeries('same-date', '2026-01-01', [makeGame(1, 'tA')]),
    makeSeries('later', '2026-01-02', [makeGame(1, 'tA')]),
  ]

  const result = teamTendencies(drafts, 'tA', { before: '2026-01-01' })

  assert.equal(result.games, 1)
  assert.equal(result.from, '2025-12-31')
  assert.equal(result.to, '2025-12-31')
})

test('teamTendencies separates phase-one and phase-two bans', () => {
  const game = makeGame(1, 'tA', { champions: { 1: 'p1', 3: 'p2', 5: 'p3', 14: 'q1', 16: 'q2' } })
  const result = teamTendencies([makeSeries('one', '2025-12-01', [game])], 'tA', { before: '2026-01-01' })

  assert.deepEqual(result.phase1Bans.map(entry => entry.championId), ['p1', 'p2', 'p3'])
  assert.deepEqual(result.phase2Bans.map(entry => entry.championId), ['q1', 'q2'])
  assert.ok(result.phase1Bans.every(entry => entry.count === 1))
  assert.ok(result.phase2Bans.every(entry => entry.count === 1))
})

test('teamTendencies splits first picks by draft order, including red acting first', () => {
  const games = [makeGame(1, 'tA'), makeGame(2, 'tB')]
  const result = teamTendencies([makeSeries('one', '2025-12-01', games)], 'tB', { before: '2026-01-01' })

  assert.deepEqual(result.firstPicks.whenFirst, {
    games: 1,
    champions: [{ championId: 'g2-c7', count: 1 }],
  })
  assert.deepEqual(result.firstPicks.whenSecond, {
    games: 1,
    champions: [{ championId: 'g1-c8', count: 1 }],
  })
})

test('teamTendencies widens below ten games and uses only the recent window at ten', () => {
  const recent = Array.from({ length: 10 }, (_, index) => makeSeries(
    `recent-${index}`,
    `2025-12-${String(index + 1).padStart(2, '0')}`,
    [makeGame(1, 'tA')],
  ))
  const old = makeSeries('old', '2025-06-01', [makeGame(1, 'tA')])
  const before = '2026-01-01'

  const widened = teamTendencies([old, ...recent.slice(0, 9)], 'tA', { before })
  const recentOnly = teamTendencies([old, ...recent], 'tA', { before })

  assert.equal(widened.window, 'all')
  assert.equal(widened.games, 10)
  assert.equal(widened.from, '2025-06-01')
  assert.equal(recentOnly.window, '180d')
  assert.equal(recentOnly.games, 10)
  assert.equal(recentOnly.from, '2025-12-01')
})

test('teamTendencies skips and counts irregular team games', () => {
  const regular = makeGame(1, 'tA')
  const irregular = makeGame(2, 'tA')
  irregular.actions[7].teamId = 'tA'
  const result = teamTendencies([makeSeries('one', '2025-12-01', [regular, irregular])], 'tA', { before: '2026-01-01' })

  assert.equal(result.games, 1)
  assert.equal(result.skipped, 1)
  assert.equal(result.byGame[1].games, 0)
})

test('teamTendencies checks new picks against prior teams but not the same or same-date series', () => {
  const previousTeam = makeSeries('previous-team', '2025-01-01', [makeGame(1, 'tX', {
    champions: { 7: 'old' },
    playerIds: { 7: 'p1' },
  })], ['tX', 'tY'])
  const first = makeGame(1, 'tA', { champions: { 7: 'old', 10: 'repeat' }, playerIds: { 7: 'p1', 10: 'p2' } })
  const second = makeGame(2, 'tA', { champions: { 7: 'fresh', 10: 'repeat' }, playerIds: { 7: 'p1', 10: 'p2' } })
  const sameDate = makeSeries('same-date', '2026-01-01', [makeGame(1, 'tA', {
    champions: { 10: 'repeat' },
    playerIds: { 10: 'p2' },
  })])
  const sameStart = makeSeries('same-start', '2025-01-10', [makeGame(1, 'tX', {
    champions: { 8: 'repeat' },
    playerIds: { 8: 'p2' },
  })], ['tX', 'tY'])
  const result = teamTendencies([
    previousTeam,
    makeSeries('two-games', '2025-01-10', [first, second]),
    sameStart,
    sameDate,
  ], 'tA', { before: '2026-01-01' })

  assert.equal(result.games, 2)
  assert.deepEqual(result.byGame[0].newPicks, { count: 4, of: 5 })
  assert.deepEqual(result.byGame[1].newPicks, { count: 5, of: 5 })
})

test('teamTendencies ranks ties by recent use and then champion ID', () => {
  const drafts = [
    makeSeries('one', '2025-12-01', [makeGame(1, 'tA', { champions: { 1: 'alpha', 3: 'beta', 5: 'one' } })]),
    makeSeries('two', '2025-12-02', [makeGame(1, 'tA', { champions: { 1: 'zulu', 3: 'two-a', 5: 'two-b' } })]),
    makeSeries('three', '2025-12-03', [makeGame(1, 'tA', { champions: { 1: 'three-a', 3: 'three-b', 5: 'three-c' } })]),
    makeSeries('four', '2025-12-04', [makeGame(1, 'tA', { champions: { 1: 'alpha', 3: 'zulu', 5: 'four' } })]),
    makeSeries('five', '2025-12-05', [makeGame(1, 'tA', { champions: { 1: 'beta', 3: 'five-a', 5: 'five-b' } })]),
  ]
  const result = teamTendencies(drafts, 'tA', { before: '2026-01-01' })

  assert.deepEqual(result.phase1Bans.slice(0, 3), [
    { championId: 'beta', count: 2 },
    { championId: 'alpha', count: 2 },
    { championId: 'zulu', count: 2 },
  ])
})