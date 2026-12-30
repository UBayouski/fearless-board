// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DRAFT_ORDER,
  buildPlannedSeries,
  gamePlan,
  type DraftActionInput,
  type DraftSession,
  type PlannedGameInput,
  type SeriesIndexEntry,
  type TeamTendencies,
} from '@fearless-board/shared'
import { parseHash, setPlanHash } from '../route'
import { planningSetupData } from '../planningSetup'
import { UiContext } from '../ui'
import { PlanSetup, type PlannedSetup } from './PlanSetup'
import { PlannedBoard } from './PlannedBoard'
import { PrepSheet } from './PrepSheet'
import { buildPrepSheetContent } from './prepSheetBlocks'
import { SeriesBoard } from './SeriesBoard'
import { SeriesPicker } from './SeriesPicker'
import { championMap, draft as fixtureDraft, model, picks, playerMap, playerRole, teamMap } from './boardFixture'
import { plannedGamesStorageKey } from '../planningStorage'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const mounted = new Map<Root, HTMLElement>()

async function render(element: React.ReactElement) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.set(root, container)
  await act(async () => root.render(element))
  return container
}

afterEach(() => {
  act(() => {
    mounted.forEach((_, root) => root.unmount())
    mounted.clear()
  })
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-theme')
  localStorage.clear()
  vi.restoreAllMocks()
})

const index: SeriesIndexEntry[] = Array.from({ length: 20 }, (_, game) => ({
  seriesId: `s${game}`,
  scheduledStart: `2025-01-${String(game + 1).padStart(2, '0')}T12:00:00Z`,
  event: 'Fixture event',
  stage: 'Fixture stage',
  teamIds: ['tA', 'tB'],
  gameCount: 3,
  winnerTeamId: null,
}))

const planningData = planningSetupData(index, teamMap, playerMap, picks)
const setup = {
  teamIds: ['tA', 'tB'] as [string, string],
  playerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'],
  seriesLength: 3 as const,
  asOf: '2025-02-01',
}

function fullLoad() {
  return {
    state: 'ready' as const,
    mode: 'full' as const,
    manifest: {
      generatedAt: '2025-02-01',
      seriesCount: index.length,
      gameCount: index.length,
      teams: [...teamMap.values()],
      players: [...playerMap.values()],
      champions: [...championMap.values()],
    },
    index,
    picks,
    teamMap,
    playerMap,
    championMap,
  }
}

function recordedGame(): PlannedGameInput {
  const roster = { tA: setup.playerIds.slice(0, 5), tB: setup.playerIds.slice(5) }
  const usedByTeam = { tA: 0, tB: 0 }
  const picksForGame: PlannedGameInput['picks'][number][] = []
  const actions = DRAFT_ORDER.map((slot, index) => {
    const teamId = slot[0] === '1' ? 'tA' : 'tB'
    const isPick = slot[2] === 'p'
    const championId = isPick ? `c${picksForGame.length + 1}` : `practice-ban-${index + 1}`
    const playerId = isPick ? roster[teamId][usedByTeam[teamId]++] : undefined
    if (playerId) picksForGame.push({
      teamId,
      playerId,
      playerName: playerMap.get(playerId)!.name,
      championId,
    })
    return {
      order: index + 1,
      type: isPick ? 'pick' as const : 'ban' as const,
      teamId,
      championId,
    }
  })
  return { actions, picks: picksForGame }
}

function sessionFor(game: PlannedGameInput): DraftSession {
  const playersByChampion = new Map(game.picks.map(pick => [pick.championId, pick.playerId]))
  const actions: DraftActionInput[] = game.actions.map(action => ({
    type: action.type,
    teamId: action.teamId,
    championId: action.championId,
    ...(playersByChampion.has(action.championId) ? { playerId: playersByChampion.get(action.championId) } : {}),
  }))
  return { firstTeamId: 'tA', actions, replay: null }
}

function planningDraft(playedGames: PlannedGameInput[] = []) {
  return buildPlannedSeries({
    teamIds: setup.teamIds,
    playerIds: setup.playerIds,
    asOf: setup.asOf,
    seriesLength: setup.seriesLength,
    playedGames,
    picks,
    playerRole,
    playerNames: Object.fromEntries([...playerMap].map(([id, player]) => [id, player.name])),
  })
}

function provider(child: React.ReactNode) {
  return React.createElement(UiContext.Provider, {
    value: { championMap, teamMap, icons: false, ddragon: '1.2.3' },
  }, child)
}

function prepPlan() {
  const plan = gamePlan(fixtureDraft, 3, picks, model, playerRole)
  plan.leverage.set('tA', {
    leverage: [{
      championId: 'c6',
      threatFromOpponent: 0.3126,
      threatFromOwn: 0.2362,
      leverage: 0.0764,
      opponentHits: [
        { playerId: 'p7', playerName: 'Player Seven', probability: 0.08 },
        { playerId: 'p6', playerName: 'Player Six', probability: 0.3126 },
      ],
      ownHits: [],
    }, {
      championId: 'c8',
      threatFromOpponent: 0.25,
      threatFromOwn: 0.21,
      leverage: 0.04,
      opponentHits: [],
      ownHits: [],
    }],
    denial: [{
      championId: 'c7',
      ownPlayerId: 'p1',
      ownPlayerName: 'Player One',
      ownProbability: 0.42,
      gamesPlayed: 4,
      threatFromOpponent: 0.27,
      opponentHits: [
        { playerId: 'p7', playerName: 'Player Seven', probability: 0.1 },
        { playerId: 'p6', playerName: 'Player Six', probability: 0.27 },
      ],
    }],
  })
  return plan
}

const tendenciesFixture: Record<string, TeamTendencies> = {
  tB: {
    games: 12,
    skipped: 1,
    from: '2024-12-01T00:00:00Z',
    to: '2025-01-20T00:00:00Z',
    window: '180d',
    phase1Bans: [{ championId: 'c5', count: 6 }],
    phase2Bans: [{ championId: 'c6', count: 4 }],
    firstPicks: {
      whenFirst: { games: 7, champions: [{ championId: 'c7', count: 3 }] },
      whenSecond: { games: 5, champions: [{ championId: 'c8', count: 2 }] },
    },
    byGame: [
      { game: 1, games: 5, bans: [{ championId: 'c5', count: 3 }], firstPicks: [{ championId: 'c7', count: 2 }], newPicks: { count: 10, of: 25 } },
      { game: 2, games: 4, bans: [{ championId: 'c6', count: 2 }], firstPicks: [{ championId: 'c8', count: 2 }], newPicks: { count: 8, of: 20 } },
      { game: '3-5', games: 3, bans: [{ championId: 'c9', count: 2 }], firstPicks: [{ championId: 'c10', count: 1 }], newPicks: { count: 9, of: 30 } },
    ],
  },
}

function prepSheet(plan = prepPlan(), tendencies = tendenciesFixture) {
  return provider(React.createElement(PrepSheet, {
    draft: fixtureDraft,
    plan,
    gameNumber: 3,
    teamId: 'tA',
    playerMap,
    plannedAsOf: setup.asOf,
    tendencies,
    onClose: () => {},
  }))
}

function prepSheetText(plan = prepPlan(), tendencies = tendenciesFixture) {
  return buildPrepSheetContent({
    draft: fixtureDraft,
    plan,
    gameNumber: 3,
    teamId: 'tA',
    playerMap,
    plannedAsOf: setup.asOf,
    tendencies,
    teamNames: new Map([...teamMap].map(([id, team]) => [id, team.name])),
    championNames: new Map([...championMap].map(([id, champion]) => [id, champion.name])),
  }).text
}

describe('Planning setup and route', () => {
  it('uses the next day after the latest data and puts recent role players first', async () => {
    expect(planningData.asOf).toBe('2025-01-21')
    expect(planningData.defaultTeams).toEqual(['tA', 'tB'])
    expect(planningData.recentPlayersByTeam.tA?.top?.[0]).toBe('p1')
    const oldTeamMap = new Map(teamMap).set('tC', { id: 'tC', name: 'Old Team' })
    const oldSeries: SeriesIndexEntry = {
      seriesId: 'old', scheduledStart: '2024-01-01T12:00:00Z', event: 'Old', stage: 'Old',
      teamIds: ['tC', 'tA'], gameCount: 3, winnerTeamId: null,
    }
    expect(planningSetupData([...index, oldSeries], oldTeamMap, playerMap, picks).teams.map(team => team.id)).not.toContain('tC')

    const onStart = vi.fn()
    const container = await render(React.createElement(PlanSetup, { data: planningData, onStart, onCancel: () => {} }))
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Team Alpha top player"]')?.value).toBe('p1')
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Team Beta top player"]')?.value).toBe('p6')
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Team Beta top player"]')?.options[1].value).toBe('p6')
    expect(document.activeElement).toBe(container.querySelector('[aria-label="Team A"]'))
    expect(container.querySelector('button[type="submit"]')?.textContent).toBe('Start planning')
  })

  it('defaults to Cloud9 and the opponent from its latest listed series', () => {
    const cloud9 = { id: '47351', name: 'Cloud9 Kia' }
    const teams = new Map(teamMap)
      .set(cloud9.id, cloud9)
      .set('tC', { id: 'tC', name: 'Team Charlie' })
      .set('tD', { id: 'tD', name: 'Team Delta' })
    const series: SeriesIndexEntry[] = [
      { ...index[0]!, seriesId: 'cloud9-old', scheduledStart: '2025-01-18T12:00:00Z', teamIds: [cloud9.id, 'tB'] },
      { ...index[0]!, seriesId: 'cloud9-latest', scheduledStart: '2025-01-20T12:00:00Z', teamIds: [cloud9.id, 'tA'] },
      { ...index[0]!, seriesId: 'latest-overall', scheduledStart: '2025-01-21T12:00:00Z', teamIds: ['tC', 'tD'] },
    ]

    expect(planningSetupData(series, teams, playerMap, picks).defaultTeams).toEqual([cloud9.id, 'tA'])
  })

  it('rejects duplicate players across the two role-ordered rosters', async () => {
    const container = await render(React.createElement(PlanSetup, { data: planningData, onStart: () => {}, onCancel: () => {} }))
    const betaTop = container.querySelector<HTMLSelectElement>('[aria-label="Team Beta top player"]')!
    await act(async () => {
      betaTop.value = 'p1'
      betaTop.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true)
    expect(container.textContent).toContain('Choose ten different players')
  })

  it('writes and parses a shareable setup hash when planning starts', async () => {
    const expectedSetup: PlannedSetup = { ...setup, seriesLength: 5, asOf: planningData.asOf }
    const onStart = vi.fn((value: PlannedSetup) => setPlanHash(value))
    const container = await render(React.createElement(PlanSetup, { data: planningData, onStart, onCancel: () => {} }))
    const length = container.querySelector<HTMLSelectElement>('[aria-label="Series length"]')!
    await act(async () => {
      length.value = '5'
      length.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => { container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click() })

    expect(onStart).toHaveBeenCalledWith(expectedSetup)
    expect(parseHash(window.location.hash).plan).toEqual({
      teamIds: setup.teamIds,
      playerIds: setup.playerIds,
      seriesLength: expectedSetup.seriesLength,
    })
    expect(parseHash(`#plan=tA.tA&r=${setup.playerIds.join('.')}&bo=3`).plan).toBeNull()
  })

  it('shows the setup entry only when the full-mode caller supplies it', async () => {
    const props = { index: [], featuredIds: new Set<string>(), teamMap, selectedId: null, onSelect: () => {} }
    const demo = await render(React.createElement(SeriesPicker, props))
    expect(demo.querySelector('button')?.textContent).not.toBe('Plan a new series')

    const onPlanNew = vi.fn()
    const full = await render(React.createElement(SeriesPicker, { ...props, onPlanNew }))
    await act(async () => { full.querySelector<HTMLButtonElement>('button')!.click() })
    expect(onPlanNew).toHaveBeenCalledOnce()
    expect(full.querySelector('button')?.textContent).toBe('Plan a new series')
  })
})

describe('Planned board', () => {
  it('does not repeat Planning in the planned series title', async () => {
    const draft = planningDraft()
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft,
      planFor: gameNumber => gamePlan(draft, gameNumber, picks, model, playerRole),
      playerMap,
      selectedGame: null,
      onSelectGame: () => {},
      planned: true,
      plannedAsOf: setup.asOf,
    })))

    expect(container.querySelector('.details')?.textContent).toBe('Planned series, game 1')
    expect(container.querySelector('.planned-label')?.textContent).toBe(`Planned series, data up to ${setup.asOf}`)
  })

  it('renders the structured paper from the current plan and tendencies', async () => {
    const plan = prepPlan()
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft: fixtureDraft,
      planFor: () => plan,
      playerMap,
      selectedGame: null,
      onSelectGame: () => {},
      planned: true,
      plannedAsOf: setup.asOf,
      plannedTendencies: tendenciesFixture,
    })))
    const trigger = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Prep sheet')
    expect(trigger).toBeDefined()
    await act(async () => {
      trigger?.click()
    })
    const paper = container.querySelector<HTMLElement>('.prep-sheet-paper')!
    const text = paper.textContent ?? ''

    for (const heading of [
      'Act on this',
      'Burned so far',
      'Lane by lane',
      'Bans to consider',
      'Picks that also deny',
      'How Team Beta drafts as the series goes on',
      'Draft plan',
    ]) expect(text).toContain(heading)
    expect(text).toContain('Game 1')
    expect(text).toContain('Champion Three')
    expect(text).toContain('Champion Four')
    expect(text).toContain('Player Six')
    expect(text).toContain('+7 pts')
    expect(text).toContain('Team Beta 31%')
    expect(text).not.toContain('no player reaches 5%')
    expect(text).toContain('denies Team Beta 27% (Player Six)')
    expect(container.querySelector('.rail')?.textContent).toContain('Team Beta 31% (Player Six), your side 24%')
    expect(container.querySelector('.rail')?.textContent).toContain('Team Beta 25%, your side 21%')
    expect(container.querySelector('.rail')?.textContent).not.toContain('no player reaches 5%')
    expect(container.querySelector('.rail')?.textContent).toContain('denies Team Beta 27% (Player Six)')
    const habits = paper.querySelector<HTMLElement>('.prep-sheet-habits')!
    expect(habits.querySelector('.prep-sheet-habits-date')?.textContent).toBe('12 games, 2024-12-01–2025-01-20')
    expect(habits.textContent).not.toMatch(/\b(valid|skipped|window)\b/iu)
    expect(paper.querySelector('.prep-sheet-draft-grid')).not.toBeNull()
    expect(paper.querySelector('.prep-sheet-draft-team-col')).not.toBeNull()
    expect(paper.querySelector('.prep-sheet-controls')).toBeNull()
    expect(container.querySelectorAll('.prep-sheet img')).toHaveLength(0)
  })

  it('shows zero burned champions and the empty-state wording for game one', async () => {
    const plan = gamePlan(fixtureDraft, 1, picks, model, playerRole)
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft: fixtureDraft,
      planFor: () => plan,
      playerMap,
      selectedGame: 1,
      onSelectGame: () => {},
    })))
    const trigger = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Prep sheet')!

    await act(async () => { trigger.click() })

    const paper = container.querySelector<HTMLElement>('.prep-sheet-paper')!
    expect(paper.querySelector('.prep-sheet-burn-count')?.textContent).toContain('0')
    expect(paper.querySelector('.prep-sheet-burn-count')?.textContent).toContain('no champions burned yet')
    expect(paper.querySelector('.prep-sheet-burned-section')?.textContent).toContain('No champions burned yet.')
  })

  it('offers the sheet on real planning boards but not in draft or reveal views', async () => {
    const plan = prepPlan()
    const onSelectGame = vi.fn()
    const realProps = {
      draft: fixtureDraft,
      planFor: () => plan,
      playerMap,
      selectedGame: 3,
      onSelectGame,
    }
    const real = await render(provider(React.createElement(SeriesBoard, realProps)))
    const trigger = [...real.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Prep sheet')
    expect(trigger).toBeDefined()

    await act(async () => { trigger?.click() })
    expect(real.querySelector('.prep-sheet-paper')?.textContent).toContain(`data before ${fixtureDraft.scheduledStart.slice(0, 10)}`)
    await act(async () => { real.querySelector<HTMLButtonElement>('.track button.game')?.click() })
    expect(real.querySelector('.prep-sheet')).toBeNull()
    expect(onSelectGame).toHaveBeenCalledWith(1)

    const draftBoard = await render(provider(React.createElement(SeriesBoard, realProps)))
    await act(async () => {
      [...draftBoard.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Practice the draft')?.click()
    })
    expect([...draftBoard.querySelectorAll('button')].some(button => button.textContent === 'Prep sheet')).toBe(false)

    const revealBoard = await render(provider(React.createElement(SeriesBoard, realProps)))
    await act(async () => {
      [...revealBoard.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Reveal game 3')?.click()
    })
    expect([...revealBoard.querySelectorAll('button')].some(button => button.textContent === 'Prep sheet')).toBe(false)
  })

  it('focuses the paper on open, closes on Escape, and restores trigger focus', async () => {
    const plan = prepPlan()
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft: fixtureDraft,
      planFor: () => plan,
      playerMap,
      selectedGame: 3,
      onSelectGame: () => {},
    })))
    const trigger = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Prep sheet')!

    await act(async () => { trigger.click() })
    const paper = container.querySelector<HTMLElement>('.prep-sheet-paper')!
    expect(document.activeElement).toBe(paper)

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(container.querySelector('.prep-sheet')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('keeps the paper in the light scheme when the app is in dark theme', async () => {
    document.documentElement.dataset.theme = 'dark'
    const container = await render(prepSheet())
    const paper = container.querySelector<HTMLElement>('.prep-sheet-paper')!

    expect(paper.dataset.colorScheme).toBe('light')
    expect(paper.style.colorScheme).toBe('light')
  })

  it('copies the named prep sheet blocks as text, including the selected ban rows', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const container = await render(prepSheet())

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Copy as text')?.click()
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledOnce()
    const copied = writeText.mock.calls[0]?.[0] ?? ''
    expect(copied).toBe(prepSheetText())
    expect(copied).toContain('Team Beta habits\n12 games, 2024-12-01–2025-01-20')
    expect(copied).not.toMatch(/\b(valid|skipped|window)\b/iu)
    expect(copied).toContain('Bans to consider for Team Alpha\nChampion Six +7 points: Team Beta 31% (Player Six) vs Team Alpha 24%')
    expect(copied).toContain('First pick when acting first (7 games): Champion Seven 3 of 7')
    expect(copied).toContain('First pick when acting second (5 games): Champion Eight 2 of 5')
    expect(copied).toContain('\nTop\n')
    expect(copied).not.toContain('no player reaches 5%')
    expect(container.textContent).toContain('Prep sheet copied.')
  })

  it.each(['from', 'to'] as const)('omits the date range when the %s date is missing', async missing => {
    const tendencies = {
      ...tendenciesFixture,
      tB: { ...tendenciesFixture.tB!, [missing]: null },
    }
    const container = await render(prepSheet(prepPlan(), tendencies))
    const habits = container.querySelector<HTMLElement>('.prep-sheet-habits')!

    expect(habits.querySelector('.prep-sheet-habits-date')?.textContent).toBe('12 games')
    expect(habits.textContent).not.toContain('date unknown')
  })

  it('selects the rendered prep sheet when clipboard access is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Permission denied')) },
    })
    const container = await render(prepSheet())

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Copy as text')?.click()
      await Promise.resolve()
    })

    const selection = window.getSelection()
    expect(selection?.toString()).toBe(prepSheetText())
    expect(selection?.toString()).toContain('Champion Six +7 points: Team Beta 31% (Player Six) vs Team Alpha 24%')
    const anchor = selection?.anchorNode
    expect(anchor instanceof HTMLPreElement || anchor?.parentElement?.tagName === 'PRE').toBe(true)
    expect(container.textContent).toContain('Prep sheet selected. Copy it with your keyboard.')
  })

  it('records a complete practice draft, opens the next game, burns picks, and focuses its first control', async () => {
    const game = recordedGame()
    const recorded = vi.fn()
    const Wrapper = () => {
      const [playedGames, setPlayed] = React.useState<PlannedGameInput[]>([])
      const draft = planningDraft(playedGames)
      const planFor = (gameNumber: number) => gamePlan(draft, gameNumber, picks, model, playerRole)
      const save = (next: PlannedGameInput) => {
        recorded(next)
        setPlayed(current => [...current, next])
      }
      return provider(React.createElement(SeriesBoard, {
        key: `${draft.games.length}-${playedGames.length}`,
        draft,
        planFor,
        playerMap,
        selectedGame: null,
        onSelectGame: () => {},
        planned: true,
        plannedAsOf: setup.asOf,
        plannedGamesPlayed: playedGames.length,
        initialSession: playedGames.length === 0 ? sessionFor(game) : undefined,
        onRecordGame: save,
        focusPlannedPractice: playedGames.length > 0,
        onPlannedFocus: () => {},
      }))
    }
    const container = await render(React.createElement(Wrapper))
    expect(container.querySelector('.planned-label')?.textContent).toContain('Planned series')
    expect(container.querySelector('button')?.textContent).not.toContain('Reveal game')
    expect([...container.querySelectorAll('button')].some(button => /replay/iu.test(button.textContent ?? ''))).toBe(false)
    expect(container.querySelector('button.primary')?.textContent).toBe('Record as game 1')

    await act(async () => { container.querySelector<HTMLButtonElement>('button.primary')!.click() })
    await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })

    expect(container.textContent).toContain('game 2')
    expect(container.querySelector('.gone')?.textContent).toBe('10')
    expect(document.activeElement?.id).toBe('planned-practice')
    expect(recorded).toHaveBeenCalledOnce()
    const result = recorded.mock.calls[0]?.[0] as PlannedGameInput
    expect(result.actions).toHaveLength(20)
    expect(result.picks).toHaveLength(10)
    expect(result.picks[0]).toMatchObject({ teamId: 'tA', playerId: 'p1', championId: 'c1' })
  })

  it('labels the Record action with the next unplayed game number', async () => {
    const draft = planningDraft([recordedGame()])
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft,
      planFor: gameNumber => gamePlan(draft, gameNumber, picks, model, playerRole),
      playerMap,
      selectedGame: null,
      onSelectGame: () => {},
      planned: true,
      plannedGamesPlayed: 1,
      initialSession: sessionFor(recordedGame()),
      onRecordGame: () => {},
    })))
    expect(container.querySelector('button.primary')?.textContent).toBe('Record as game 2')
  })

  it('restores recorded games from local storage, removes the last game, and tolerates blocked storage', async () => {
    const savedGame = recordedGame()
    const key = plannedGamesStorageKey(setup)
    localStorage.setItem(key, JSON.stringify([savedGame]))
    const load = fullLoad()
    const renderBoard = () => render(provider(React.createElement(PlannedBoard, { setup, load, model })))
    const container = await renderBoard()

    expect(container.textContent).toContain('game 2')
    expect(container.querySelector('.gone')?.textContent).toBe('10')
    expect(container.querySelectorAll('.track .game')).toHaveLength(2)
    expect(container.querySelector('.track button')).toBeNull()
    expect([...container.querySelectorAll<HTMLButtonElement>('button.ghost')].some(button => button.textContent === 'Remove last game')).toBe(true)

    const removeButton = [...container.querySelectorAll<HTMLButtonElement>('button.ghost')].find(button => button.textContent === 'Remove last game')!
    await act(async () => { removeButton.click() })
    expect(container.textContent).toContain('game 1')
    expect(container.querySelector('.gone')?.textContent).toBe('0')
    expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toEqual([])

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage blocked') })
    const withoutStorage = await renderBoard()
    expect(withoutStorage.textContent).toContain('game 1')
    expect(withoutStorage.querySelector('.gone')?.textContent).toBe('0')
  })

  it('shows a completed series without a phantom next game and offers only removal', async () => {
    const threeGames = [recordedGame(), recordedGame(), recordedGame()]
    const draft = planningDraft(threeGames)
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft,
      planFor: gameNumber => gamePlan(draft, gameNumber, picks, model, playerRole),
      playerMap,
      selectedGame: null,
      onSelectGame: () => {},
      planned: true,
      plannedAsOf: setup.asOf,
      plannedComplete: true,
      plannedGamesPlayed: 3,
      onRemoveLastGame: () => {},
      focusPlannedPractice: true,
    })))
    await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })

    expect(container.textContent).toContain('Series complete')
    expect(container.querySelectorAll('.track .game')).toHaveLength(3)
    expect(container.textContent).not.toContain('game 4')
    expect(container.querySelector('#planned-practice')).toBeNull()
    expect(container.querySelector('button')?.textContent).toBe('Remove last game')
    expect(document.activeElement?.id).toBe('planned-complete')
  })

  it('keeps compared role labels out of visible text while naming the regions and navigations', async () => {
    const plan = gamePlan(fixtureDraft, 3, picks, model, playerRole)
    const container = await render(provider(React.createElement(SeriesBoard, {
      draft: fixtureDraft,
      planFor: () => plan,
      playerMap,
      selectedGame: 3,
      onSelectGame: () => {},
    })))

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Reveal game 3')!.click()
    })
    const comparison = [...container.querySelectorAll<HTMLDetailsElement>('details')]
      .find(details => details.querySelector('summary')?.textContent === 'Compare with forecasts')!
    await act(async () => { comparison.querySelector('summary')!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

    expect(comparison.open).toBe(true)
    expect(container.textContent?.toLowerCase()).not.toContain('compared with forecasts')
    expect(container.querySelector('section.lanes[aria-label="top, compared with forecasts"]')).not.toBeNull()
    expect([...container.querySelectorAll<HTMLElement>('nav.roles')].map(nav => nav.getAttribute('aria-label')))
      .toEqual(['Role', 'Role, compared with forecasts'])
  })
})