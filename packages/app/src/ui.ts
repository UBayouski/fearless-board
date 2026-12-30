import { createContext, useContext } from 'react'
import { seriesOutlook, type ChampionRef, type GamePlan, type GamePlanPlayer, type SeriesDraft, type TeamRef } from '@fearless-board/shared'

/** What every part of the board needs to show a champion or a team. */
export interface BoardUi {
  championMap: Map<string, ChampionRef>
  teamMap: Map<string, TeamRef>
  /** Champion icons on. When off no image element is rendered, so nothing is requested from Riot's server. */
  icons: boolean
  /** Data Dragon release the icons are loaded from; without it there are no icons. */
  ddragon?: string
}

export const UiContext = createContext<BoardUi>({ championMap: new Map(), teamMap: new Map(), icons: false })

export const useUi = () => useContext(UiContext)

/** A likelihood as text. A positive value that rounds to zero is "<1%", never "0%". */
export function pctText(probability: number): string {
  const rounded = Math.round(probability * 100)
  return rounded === 0 && probability > 0 ? '<1%' : `${rounded}%`
}

export function gamesWithDateRangeText(games: number, from: string | null, to: string | null): string {
  return from && to ? `${games} games, ${dateText(from)}–${dateText(to)}` : `${games} games`
}

export const dateText = (date: string) => date.slice(0, 10)

export function scoreboardDetails(draft: Pick<SeriesDraft, 'event' | 'stage'>): string[] {
  return [draft.event.replace(' - ', ' '), draft.stage.toLowerCase()].filter(Boolean)
}

export function burnedSharesFor(plan: GamePlan): Map<string, number> {
  const shares = new Map<string, number>()
  for (const team of seriesOutlook(plan).teams) {
    for (const player of team.players) shares.set(player.playerId, player.burnedShare)
  }
  return shares
}

export function playedSet(player: GamePlanPlayer): Set<string> {
  return new Set([...player.pool.credible, ...player.pool.burned].map(entry => entry.championId))
}

export const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

export const ROLES = ['top', 'jungle', 'mid', 'bot', 'support'] as const

/** How many ranked picks a player shows when planning, and what counts as a forecast hit on reveal. */
export const PLANNING_PICKS = 5
