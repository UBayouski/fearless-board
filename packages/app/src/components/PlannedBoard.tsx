import { useEffect, useMemo, useState } from 'react'
import { buildPlannedSeries, gamePlan, type PickModel, type PlannedGameInput, type Role, type TeamTendencies } from '@fearless-board/shared'
import { dataUrl, type Load, type PlanFor } from '../data'
import { plannedGamesStorageKey } from '../planningStorage'
import type { PlannedSetup } from './PlanSetup'
import { SeriesBoard } from './SeriesBoard'

type FullLoad = Extract<Load, { state: 'ready' }>
const ROLES: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']

function validStoredGames(value: unknown): value is PlannedGameInput[] {
  const isRecord = (item: unknown): item is Record<string, unknown> => item !== null && typeof item === 'object'
  return Array.isArray(value) && value.every(game => {
    if (!isRecord(game) || !Array.isArray(game.actions) || game.actions.length !== 20 || !Array.isArray(game.picks) || game.picks.length !== 10) return false
    const actionsValid = game.actions.every(action => isRecord(action)
      && typeof action.order === 'number'
      && (action.type === 'ban' || action.type === 'pick')
      && typeof action.teamId === 'string'
      && typeof action.championId === 'string')
    const picksValid = game.picks.every(pick => isRecord(pick)
      && typeof pick.teamId === 'string'
      && typeof pick.playerId === 'string'
      && typeof pick.playerName === 'string'
      && typeof pick.championId === 'string')
    return actionsValid && picksValid
  })
}

function readGames(key: string): PlannedGameInput[] {
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    return validStoredGames(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function PlannedBoard({
  setup,
  load,
  model,
}: {
  setup: PlannedSetup
  load: FullLoad
  model?: PickModel
}) {
  const key = useMemo(() => plannedGamesStorageKey(setup), [setup])
  const [playedGames, setPlayedGames] = useState<PlannedGameInput[]>(() => readGames(key))
  const [focusNextGame, setFocusNextGame] = useState(false)
  const [tendencies, setTendencies] = useState<Record<string, TeamTendencies>>({})
  const playerRole = useMemo(() => new Map<string, Role | null>([...load.playerMap].map(([id, player]) => [id, player.role])), [load.playerMap])
  const playerNames = useMemo(() => Object.fromEntries([...load.playerMap].map(([id, player]) => [id, player.name])), [load.playerMap])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const response = await fetch(dataUrl('tendencies.json'))
        if (!response.ok) return
        const value: unknown = await response.json()
        if (active && value !== null && typeof value === 'object' && !Array.isArray(value)) {
          setTendencies(value as Record<string, TeamTendencies>)
        }
      } catch {
        // The rest of the planning board works when the optional history file is unavailable.
      }
    })()
    return () => { active = false }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(playedGames))
    } catch {
      // Planning continues in memory when storage is unavailable.
    }
  }, [key, playedGames])

  const setupValid = useMemo(() => !setup.teamIds.some(teamId => !load.teamMap.has(teamId))
    && new Set(setup.teamIds).size === 2
    && setup.playerIds.length === 10
    && new Set(setup.playerIds).size === 10
    && setup.playerIds.every((playerId, index) => playerRole.get(playerId) === ROLES[index % ROLES.length]), [setup, load.teamMap, playerRole])

  const built = useMemo(() => {
    if (!setupValid) return { draft: null, error: 'The saved team or role-ordered roster no longer matches the manifest' }
    try {
      return {
        draft: buildPlannedSeries({
          teamIds: setup.teamIds,
          playerIds: setup.playerIds,
          asOf: setup.asOf,
          seriesLength: setup.seriesLength,
          playedGames,
          picks: load.picks,
          playerRole,
          playerNames,
        }),
        error: null,
      }
    } catch (error) {
      return { draft: null, error: error instanceof Error ? error.message : String(error) }
    }
  }, [setupValid, setup, playedGames, load.picks, playerRole, playerNames])

  const planFor: PlanFor = gameNumber => built.draft && model
    ? gamePlan(built.draft, gameNumber, load.picks, model, playerRole)
    : null

  if (!built.draft) return <p role="alert">This planned series cannot be opened: {built.error}</p>
  if (!model) return <p className="lineup-note">Loading the forecast…</p>

  const complete = playedGames.length >= setup.seriesLength
  const recordGame = (game: PlannedGameInput) => {
    setPlayedGames(current => current.length >= setup.seriesLength ? current : [...current, game])
    setFocusNextGame(true)
  }
  const removeLastGame = () => {
    setPlayedGames(current => current.slice(0, -1))
    setFocusNextGame(true)
  }

  return (
    <SeriesBoard
      key={`${built.draft.seriesId}-${built.draft.games.length}-${playedGames.length}`}
      draft={built.draft}
      planFor={planFor}
      playerMap={load.playerMap}
      selectedGame={null}
      onSelectGame={() => {}}
      planned
      plannedAsOf={setup.asOf}
      plannedTendencies={tendencies}
      plannedComplete={complete}
      plannedGamesPlayed={playedGames.length}
      onRecordGame={recordGame}
      onRemoveLastGame={removeLastGame}
      focusPlannedPractice={focusNextGame}
      onPlannedFocus={() => setFocusNextGame(false)}
    />
  )
}