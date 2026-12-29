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
} from '@fearless-board/shared'
import { parseHash, setPlanHash } from '../route'
import { planningSetupData } from '../planningSetup'
import { UiContext } from '../ui'
import { PlanSetup, type PlannedSetup } from './PlanSetup'
import { PlannedBoard } from './PlannedBoard'
import { SeriesBoard } from './SeriesBoard'
import { SeriesPicker } from './SeriesPicker'
import { championMap, model, picks, playerMap, playerRole, teamMap } from './boardFixture'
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
})