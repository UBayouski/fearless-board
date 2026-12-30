import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  GameDraft,
  GamePlan,
  GamePlanPlayer,
  PickLikelihood,
  PlayerRef,
  PoolEntry,
  Role,
  SeriesDraft,
  TeamTendencies,
} from '@fearless-board/shared'
import { buildPrepSheetContent } from './prepSheetBlocks.ts'
import { likeliestHit } from './railAdvice.ts'

const roles: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']
const teamNames = new Map([['tA', 'Team Alpha'], ['tB', 'Team Beta']])
const playerMap = new Map<string, PlayerRef>([
  ...roles.map(role => [`a-${role}`, { id: `a-${role}`, name: `Alpha ${role}`, role }] as const),
  ...roles.map(role => [`b-${role}`, { id: `b-${role}`, name: `Beta ${role}`, role }] as const),
])
const championNames = new Map([
  ['ban-champ', 'Priority'], ['deny-champ', 'Deny Pick'], ['played-champ', 'Played Pick'],
  ['new-champ', 'New Pick'], ['burned-champ', 'Burned Pick'], ['habit-burned', 'Habit Burned'],
  ['habit-open', 'Habit Open'], ['g1-a-top', 'Alpha top game 1'], ['g1-a-jungle', 'Alpha jungle game 1'],
  ['g1-a-mid', 'Alpha mid game 1'], ['g1-a-bot', 'Alpha bot game 1'], ['g1-a-support', 'Alpha support game 1'],
  ['g1-b-top', 'Beta top game 1'], ['g1-b-jungle', 'Beta jungle game 1'], ['g1-b-mid', 'Beta mid game 1'],
  ['g1-b-bot', 'Beta bot game 1'], ['g1-b-support', 'Beta support game 1'],
  ['g2-a', 'Alpha game 2 pick'], ['g2-b', 'Beta game 2 pick'],
  ['current-only', 'Current game champion'], ['future-only', 'Future game champion'],
])

function pick(playerId: string, teamId: string, championId: string) {
  return { playerId, teamId, championId, playerName: playerMap.get(playerId)?.name ?? playerId }
}

function game(gameNumber: number, winnerTeamId: string | null, picks: GameDraft['picks'], sides: GameDraft['sides'] = { blue: 'tA', red: 'tB' }): GameDraft {
  return { gameId: `g${gameNumber}`, gameNumber, patch: null, sides, winnerTeamId, actions: [], picks }
}

const game1Picks = [
  pick('a-support', 'tA', 'g1-a-support'), pick('b-support', 'tB', 'g1-b-support'),
  pick('a-mid', 'tA', 'g1-a-mid'), pick('b-mid', 'tB', 'g1-b-mid'),
  pick('a-top', 'tA', 'g1-a-top'), pick('b-top', 'tB', 'g1-b-top'),
  pick('a-jungle', 'tA', 'g1-a-jungle'), pick('b-jungle', 'tB', 'g1-b-jungle'),
  pick('a-bot', 'tA', 'g1-a-bot'), pick('b-bot', 'tB', 'g1-b-bot'),
]
const realDraft: SeriesDraft = {
  seriesId: 'real', event: 'League - Split 2026', stage: 'PLAYOFFS', scheduledStart: '2026-03-03T12:00:00Z',
  teamIds: ['tA', 'tB'],
  games: [
    game(1, 'tA', game1Picks),
    game(2, 'tB', [pick('a-top', 'tA', 'g2-a'), pick('b-top', 'tB', 'g2-b')], { blue: 'tB', red: 'tA' }),
    game(3, 'tA', [pick('a-top', 'tA', 'current-only')], { blue: 'tB', red: 'tA' }),
    game(4, 'tB', [pick('b-top', 'tB', 'future-only')]),
  ],
}

function poolEntry(championId: string): PoolEntry {
  return { championId, games: 1, wins: 1, lastPlayed: '2026-01-01' }
}

function likelihood(championId: string, probability: number): PickLikelihood {
  return { championId, probability, features: { recentGames: 1, played: 1, roleMeta: 1, roleAllTime: 1 } }
}

function planPlayer(playerId: string, role: Role): GamePlanPlayer {
  return {
    playerId,
    playerName: playerMap.get(playerId)!.name,
    role,
    pool: {
      credible: ['ban-champ', 'deny-champ', 'played-champ', 'c-left'].map(poolEntry),
      burned: [poolEntry('burned-champ')],
    },
    likelihoods: [
      likelihood('ban-champ', 0.5), likelihood('deny-champ', 0.3), likelihood('played-champ', 0.1),
      likelihood('new-champ', 0.06), likelihood('burned-champ', 0.04),
    ],
    startLikelihoods: [likelihood('burned-champ', 0.75), likelihood('played-champ', 0.25)],
    priorGames: playerId === 'a-top' ? 19 : 24,
    ...(playerId === 'a-top' ? { substitute: true } : {}),
  }
}

const hitList = [
  { playerId: 'b-top', playerName: 'Beta top', probability: 0.08 },
  { playerId: 'b-jungle', playerName: 'Beta jungle', probability: 0.3126 },
  { playerId: 'b-mid', playerName: 'Beta mid', probability: 0.3126 },
]
const gamePlan: GamePlan = {
  lineup: {},
  lineupChanged: new Map(),
  burned: new Set(['burned-champ', 'habit-burned']),
  burnedByGame: new Map(),
  availableChampions: new Set(),
  players: ['tA', 'tB'].map(teamId => [teamId, new Map(roles.map(role => {
    const id = `${teamId === 'tA' ? 'a' : 'b'}-${role}`
    return [role, planPlayer(id, role)]
  }))]),
  unknownRolePlayers: [],
  leverage: new Map([['tA', {
    leverage: [
      { championId: 'ban-champ', threatFromOpponent: 0.3126, threatFromOwn: 0.2362, leverage: 0.0764, opponentHits: hitList, ownHits: [] },
      { championId: 'new-champ', threatFromOpponent: 0.25, threatFromOwn: 0.21, leverage: 0.04, opponentHits: [], ownHits: [] },
    ],
    denial: [{ championId: 'deny-champ', ownPlayerId: 'a-top', ownPlayerName: 'Alpha top', ownProbability: 0.46, gamesPlayed: 4, threatFromOpponent: 0.38, opponentHits: hitList }],
  }]]),
  game: realDraft.games[2]!,
}

const habits: TeamTendencies = {
  games: 6,
  skipped: 0,
  from: '2026-01-01T00:00:00Z',
  to: '2026-02-01T00:00:00Z',
  window: '180d',
  phase1Bans: [{ championId: 'habit-burned', count: 3 }],
  phase2Bans: [{ championId: 'habit-open', count: 2 }],
  firstPicks: {
    whenFirst: { games: 3, champions: [{ championId: 'habit-open', count: 2 }] },
    whenSecond: { games: 3, champions: [] },
  },
  byGame: [
    { game: 1, games: 4, bans: [{ championId: 'habit-burned', count: 2 }], firstPicks: [], newPicks: { count: 3, of: 20 } },
    { game: 2, games: 2, bans: [], firstPicks: [], newPicks: { count: 1, of: 10 } },
    { game: '3-5', games: 0, bans: [], firstPicks: [], newPicks: { count: 0, of: 0 } },
  ],
}

function content({
  draft = realDraft,
  plan = gamePlan,
  gameNumber = 3,
  tendencies = { tB: habits },
  plannedAsOf,
}: {
  draft?: SeriesDraft
  plan?: GamePlan
  gameNumber?: number
  tendencies?: Record<string, TeamTendencies>
  plannedAsOf?: string
} = {}) {
  return buildPrepSheetContent({
    draft, plan, gameNumber, teamId: 'tA', playerMap, plannedAsOf, tendencies,
    teamNames, championNames,
  })
}

test('real series content uses only earlier winners, score, sides and role-ordered picks', () => {
  const built = content()
  assert.equal(built.header.title, 'Game 3 prep: Team Alpha vs Team Beta')
  assert.equal(built.header.matchDetails, 'League Split 2026, playoffs')
  assert.deepEqual(built.header.scoreBefore, { first: 1, second: 1 })
  assert.deepEqual(built.header.side, { teamId: 'tA', side: 'red' })
  assert.equal(built.header.dataDate, '2026-03-03')
  assert.equal(built.header.dataDateLabel, 'data before')
  assert.equal(built.header.burnedCount, 2)
  assert.deepEqual(built.burned.map(game => game.winnerTeamId), ['tA', 'tB'])
  assert.deepEqual(built.burned[0]?.teams[0]?.picks, roles.map(role => `Alpha ${role} game 1`))
  assert.match(built.text, /series 1–1/)
  assert.match(built.text, /2 champions burned in games 1–2/)
  assert.match(built.text, /Game 1, won by Team Alpha/)
  assert.doesNotMatch(built.text, /Current game champion|Future game champion|Game 3, won by|Game 4, won by/)
})

test('empty burned state has a sentence in the header', () => {
  const built = content({ plan: { ...gamePlan, burned: new Set() } })
  assert.equal(built.sections[0]?.lines[1], 'No champions burned yet.')
})

test('planned content omits score, side and winners and labels the exclusive planning date', () => {
  const built = content({ plannedAsOf: '2026-03-04T00:00:00Z' })
  assert.equal(built.header.scoreBefore, null)
  assert.equal(built.header.side, null)
  assert.equal(built.header.dataDate, '2026-03-04')
  assert.equal(built.header.dataDateLabel, 'data up to')
  assert.ok(built.burned.every(game => game.winnerTeamId === null))
  assert.equal(built.footer, 'Forecasts and habits use data up to 2026-03-04.')
  assert.doesNotMatch(built.text, /series 1–1|red side|won by/)
})

test('lane content shares board order, flags, burned share and pick-list labels', () => {
  const built = content()
  assert.deepEqual(built.lanes.map(lane => lane.role), roles)
  assert.equal(built.lanes[0]?.advised?.playerName, 'Alpha top')
  assert.equal(built.lanes[0]?.opponent?.playerName, 'Beta top')
  assert.equal(built.lanes[0]?.advised?.left, 4)
  assert.equal(built.lanes[0]?.advised?.burnedShare, 0.75)
  assert.equal(built.lanes[0]?.advised?.substitute, true)
  assert.equal(built.lanes[0]?.advised?.limitedHistory, true)
  assert.deepEqual(
    built.lanes[0]?.opponent?.picks.slice(0, 2).map(({ onBanList, onDenyList, newToPlayer }) => [onBanList, onDenyList, newToPlayer]),
    [[true, false, false], [false, true, false]],
  )
  assert.deepEqual(
    built.lanes[0]?.advised?.picks.map(({ onBanList, onDenyList, newToPlayer }) => [onBanList, onDenyList, newToPlayer]),
    [[true, false, false], [false, true, false], [false, false, false], [true, false, true], [false, false, false]],
  )
  assert.match(built.text, /ban list/)
  assert.match(built.text, /deny list/)
  assert.match(built.text, /never picked by this player before/)
  assert.match(built.text, /Alpha top \(substitute, limited history\)/)
})

test('advice selects the highest hit without changing tie order and labels team chance', () => {
  const built = content()
  assert.equal(likeliestHit(hitList)?.playerName, 'Beta jungle')
  assert.equal(built.bans[0]?.opponentPlayerName, 'Beta jungle')
  assert.equal(built.denial[0]?.opponentPlayerName, 'Beta jungle')
  assert.match(built.text, /Team Beta 31% \(Beta jungle\) vs Team Alpha 24%/)
  assert.match(built.text, /denies Team Beta 38% \(Beta jungle\)/)
  assert.match(built.text, /Team Beta 25% vs Team Alpha 21%/)
  assert.doesNotMatch(built.text, /no player reaches 5%/)
})

test('whole prep-sheet text uses the expected wording and fixture denominators', () => {
  const smallDraft: SeriesDraft = {
    ...realDraft,
    games: [
      game(1, 'tA', [
        pick('a-top', 'tA', 'burned-champ'),
        pick('b-top', 'tB', 'g1-b-top'),
      ]),
      game(2, 'tB', [], { blue: 'tB', red: 'tA' }),
    ],
  }
  const players: GamePlan['players'] = gamePlan.players.map(([teamId, roleMap]) => {
    const top = roleMap.get('top')!
    return [teamId, new Map<Role, GamePlanPlayer>([['top', { ...top, likelihoods: [] }]])] as [string, Map<Role, GamePlanPlayer>]
  })
  const advice = gamePlan.leverage.get('tA')!
  const smallPlan: GamePlan = {
    ...gamePlan,
    burned: new Set(['burned-champ']),
    players,
    leverage: new Map([['tA', { leverage: [advice.leverage[0]!], denial: [advice.denial[0]!] }]]),
    game: smallDraft.games[1]!,
  }
  const smallHabits: TeamTendencies = {
    ...habits,
    games: 12,
    byGame: [
      { game: 1, games: 4, bans: [{ championId: 'habit-burned', count: 2 }], firstPicks: [{ championId: 'habit-open', count: 1 }], newPicks: { count: 1, of: 5 } },
      { game: 2, games: 2, bans: [], firstPicks: [], newPicks: { count: 0, of: 0 } },
      { game: '3-5', games: 0, bans: [], firstPicks: [], newPicks: { count: 0, of: 0 } },
    ],
    firstPicks: {
      whenFirst: { games: 7, champions: [{ championId: 'habit-open', count: 3 }] },
      whenSecond: { games: 5, champions: [{ championId: 'habit-burned', count: 2 }] },
    },
  }
  const built = buildPrepSheetContent({
    draft: smallDraft,
    plan: smallPlan,
    gameNumber: 2,
    teamId: 'tA',
    playerMap,
    tendencies: { tB: smallHabits },
    teamNames,
    championNames,
  })

  assert.equal(built.text, `Game 2 prep: Team Alpha vs Team Beta
League Split 2026, playoffs · series 1–0 · Team Alpha red side · advice for Team Alpha · data before 2026-03-03
1 champions burned in games 1–1

Bans to consider for Team Alpha
Priority +7 points: Team Beta 31% (Beta jungle) vs Team Alpha 24%

Picks that also deny
Deny Pick: Alpha top 46%, denies Team Beta 38% (Beta jungle)

Lane by lane
Top
Team Alpha, Alpha top (substitute, limited history): 4 left, 75% of usual picks burned. no available forecasts
Team Beta, Beta top: 4 left, 75% of usual picks burned. no available forecasts
Jungle
Team Alpha: no player in this role.
Team Beta: no player in this role.
Mid
Team Alpha: no player in this role.
Team Beta: no player in this role.
Bot
Team Alpha: no player in this role.
Team Beta: no player in this role.
Support
Team Alpha: no player in this role.
Team Beta: no player in this role.

Team Beta habits
12 games, 2026-01-01–2026-02-01
Game 1 (4 games): bans Habit Burned 2 of 4; first picks Habit Open 1 of 4; new picks 1 of 5
Game 2 (2 games): bans —; first picks —; new picks 0 of 0
No earlier games 3–5.
Phase 1 bans (12 games): Habit Burned 3 of 12
Phase 2 bans (12 games): Habit Open 2 of 12
First pick when acting first (7 games): Habit Open 3 of 7
First pick when acting second (5 games): Habit Burned 2 of 5

Burned so far
Game 1, won by Team Alpha: Team Alpha: Burned Pick; Team Beta: Beta top game 1

Illustration: forecasts use player history before 2026-03-03 with a model fitted on all games. Habits: series that started earlier.`)
})

test('habits mark burned champions and cover absent, sparse and empty game buckets', () => {
  const built = content()
  assert.equal(built.habits.status, 'available')
  assert.equal(built.habits.phase1Bans[0]?.burned, true)
  assert.equal(built.habits.phase2Bans[0]?.burned, false)
  assert.equal(built.habits.byGame[2]?.message, 'No earlier games 3–5.')
  assert.match(built.text, /Habit Burned 3 of 6 \(burned\)/)
  assert.match(built.text, /No earlier games 3–5\./)

  const sparse = content({ tendencies: { tB: { ...habits, games: 4 } } })
  assert.equal(sparse.habits.status, 'few')
  assert.match(sparse.text, /Too few earlier games to show habits\./)

  const missing = content({ tendencies: {} })
  assert.equal(missing.habits.status, 'none')
  assert.match(missing.text, /No earlier team habits are available\./)
})