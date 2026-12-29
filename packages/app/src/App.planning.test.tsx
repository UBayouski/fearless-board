// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Manifest, SeriesIndexEntry } from '@fearless-board/shared'
import { setPlanHash } from './route'
import App from './App'
import { buildPlanFor, dataUrl, loadSeries } from './data'
import { championMap, model, picks, playerMap, teamMap } from './components/boardFixture'

const mocks = vi.hoisted(() => ({
  buildPlanFor: vi.fn(),
  dataUrl: vi.fn((path: string) => `data/${path}`),
  loadAll: vi.fn(),
  loadSeries: vi.fn(),
}))

vi.mock('./data', () => mocks)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Root[] = []

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  window.location.hash = ''
  vi.restoreAllMocks()
})

it('opens a planned hash without fetching a historical series or its notes', async () => {
  const index: SeriesIndexEntry[] = [{
    seriesId: 'historical-series',
    scheduledStart: '2025-01-20T12:00:00Z',
    event: 'Fixture event',
    stage: 'Fixture stage',
    teamIds: ['tA', 'tB'],
    gameCount: 3,
    winnerTeamId: null,
  }]
  const manifest: Manifest = {
    generatedAt: '2025-01-21',
    seriesCount: 1,
    gameCount: 3,
    ddragon: '1.2.3',
    notes: { model: 'prompt-v3', count: 1 },
    teams: [...teamMap.values()],
    players: [...playerMap.values()],
    champions: [...championMap.values()],
  }
  const loaded = { state: 'ready' as const, mode: 'full' as const, manifest, index, picks, teamMap, playerMap, championMap }
  mocks.loadAll.mockResolvedValue(loaded)
  mocks.buildPlanFor.mockReturnValue(() => null)
  mocks.loadSeries.mockResolvedValue(null)
  setPlanHash({ teamIds: ['tA', 'tB'], playerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'], seriesLength: 3 })

  const requests: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input)
    requests.push(url)
    return {
      ok: true,
      json: async () => url.endsWith('model.json') ? model : null,
    } as Response
  })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  roots.push(root)
  await act(async () => root.render(React.createElement(App)))
  await act(async () => { await Promise.resolve(); await Promise.resolve() })

  expect(container.textContent).toContain('Planned series')
  expect(container.textContent).not.toContain('historical-series')
  expect(container.querySelector('.gone')?.textContent).toBe('0')
  expect(container.querySelector('.note')).toBeNull()
  expect([...container.querySelectorAll('button')].some(button => /reveal|replay/iu.test(button.textContent ?? ''))).toBe(false)
  expect(loadSeries).not.toHaveBeenCalled()
  expect(requests.some(url => url.includes('historical-series.json'))).toBe(false)
  expect(requests.some(url => url.includes('/notes/'))).toBe(false)
  expect(requests.some(url => url.endsWith('/tendencies.json'))).toBe(true)
  expect(buildPlanFor).toHaveBeenCalled()
  expect(dataUrl).toHaveBeenCalled()
})