import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PlayerRoleObservation, Role } from '@fearless-board/shared'
import { parseCSV, type GameRow, type SeriesRow } from './csv.ts'
import { readJsonlZst } from './zst.ts'

export interface PlayerPosition {
  x: number
  y: number
}

export interface PlayerRoleData {
  playerId: string
  name: string
  teamId: string
  side: string
  positions: PlayerPosition[]
}

export interface EndGamePlayer {
  playerId: string
  name: string
  side: string
  slayCount: number
  totalMoneyEarned: number
}

export function classifyRoles2e(
  endPlayers: EndGamePlayer[],
  positions: Map<string, PlayerRoleData>,
): Map<string, Role> | null {
  if (endPlayers.length !== 5) return null

  const sortedBySlay = [...endPlayers].sort((a, b) => b.slayCount - a.slayCount)
  const jungler = sortedBySlay[0]
  const nonJungle = endPlayers.filter(p => p.playerId !== jungler.playerId)
  const support = nonJungle.reduce((best, p) =>
    p.totalMoneyEarned < best.totalMoneyEarned ? p : best
  )
  const remaining = nonJungle.filter(p => p.playerId !== support.playerId)
  if (remaining.length !== 3) return null

  const supportPos = positions.get(support.playerId)
  if (!supportPos || supportPos.positions.length === 0) return null

  const avgSupportX = supportPos.positions.reduce((s, v) => s + v.x, 0) / supportPos.positions.length
  const avgSupportY = supportPos.positions.reduce((s, v) => s + v.y, 0) / supportPos.positions.length
  function distTo(playerId: string, x: number, y: number): number {
    const pos = positions.get(playerId)
    if (!pos || pos.positions.length === 0) return Infinity
    const avgX = pos.positions.reduce((s, v) => s + v.x, 0) / pos.positions.length
    const avgY = pos.positions.reduce((s, v) => s + v.y, 0) / pos.positions.length
    return Math.sqrt((avgX - x) ** 2 + (avgY - y) ** 2)
  }

  const distToSupport = (playerId: string) => distTo(playerId, avgSupportX, avgSupportY)
  const distToCenter = (playerId: string) => distTo(playerId, 8150, 8150)
  const bot = remaining.reduce((best, p) =>
    distToSupport(p.playerId) < distToSupport(best.playerId) ? p : best
  )
  const afterBot = remaining.filter(p => p.playerId !== bot.playerId)
  if (afterBot.length !== 2) return null

  const mid = afterBot.reduce((best, p) =>
    distToCenter(p.playerId) < distToCenter(best.playerId) ? p : best
  )
  const top = afterBot.find(p => p.playerId !== mid.playerId)
  if (!top) return null

  return new Map([
    [jungler.playerId, 'jungle'],
    [support.playerId, 'support'],
    [bot.playerId, 'bot'],
    [mid.playerId, 'mid'],
    [top.playerId, 'top'],
  ])
}

export async function readPlayerRoleObservations(dataDir: string): Promise<PlayerRoleObservation[]> {
  const games = parseCSV<GameRow>(resolve(dataDir, 'meta/games.csv'))
    .filter(row => row.title === 'lol' && row.finished === 'True')
  const gamesBySeries = new Map<string, GameRow[]>()
  for (const game of games) {
    const rows = gamesBySeries.get(game.series_id) ?? []
    rows.push(game)
    gamesBySeries.set(game.series_id, rows)
  }
  const seriesRows = parseCSV<SeriesRow>(resolve(dataDir, 'lol/series.csv'))
  const observations: PlayerRoleObservation[] = []

  for (const series of seriesRows) {
    const path = resolve(dataDir, series.file)
    if (!existsSync(path)) continue
    const scheduledStartByGame = new Map((gamesBySeries.get(series.series_id) ?? []).map(game => [game.game_id, series.scheduled_start]))
    const positionsByGame = new Map<string, Map<string, PlayerRoleData>>()
    const endPlayersByGame = new Map<string, EndGamePlayer[]>()
    let gameStartedAt: string | null = null
    let currentGameId: string | null = null

    for await (const line of readJsonlZst(path)) {
      const events = (line as any).events || []
      for (const event of events) {
        if (event.type === 'series-started-game') {
          gameStartedAt = event.target.state.startedAt
          currentGameId = event.target.id as string
          positionsByGame.set(currentGameId, new Map())
        }
        if (event.actor?.state?.game?.position && gameStartedAt && currentGameId) {
          const elapsed = (Date.parse(String((line as any).occurredAt)) - Date.parse(gameStartedAt)) / 1000
          if (elapsed >= 90 && elapsed <= 300) {
            const actor = event.actor.state
            const gamePositions = positionsByGame.get(currentGameId)
            if (!gamePositions) continue
            let player = gamePositions.get(actor.id)
            if (!player) {
              player = { playerId: actor.id, name: actor.name, teamId: actor.teamId, side: actor.side, positions: [] }
              gamePositions.set(actor.id, player)
            }
            player.positions.push({ x: actor.game.position.x, y: actor.game.position.y })
          }
        }
        if (event.type === 'series-ended-game' && event.target?.state?.teams) {
          const gameId = event.target.id as string
          const players: EndGamePlayer[] = []
          for (const team of event.target.state.teams) {
            for (const player of team.players || []) {
              let slayCount = 0
              if (Array.isArray(player.objectives)) {
                for (const objective of player.objectives) {
                  if (objective.type?.startsWith('slay')) slayCount += objective.completionCount || 0
                }
              }
              players.push({
                playerId: player.id,
                name: player.name,
                side: team.side,
                slayCount,
                totalMoneyEarned: player.totalMoneyEarned ?? 0,
              })
            }
          }
          endPlayersByGame.set(gameId, players)
        }
      }
    }

    for (const [gameId, endPlayers] of endPlayersByGame) {
      const scheduledStart = scheduledStartByGame.get(gameId)
      const positions = positionsByGame.get(gameId)
      if (!scheduledStart || !positions) continue
      const bySide = new Map<string, EndGamePlayer[]>()
      for (const player of endPlayers) {
        const sidePlayers = bySide.get(player.side) ?? []
        sidePlayers.push(player)
        bySide.set(player.side, sidePlayers)
      }
      for (const sidePlayers of bySide.values()) {
        if (sidePlayers.length !== 5) continue
        const roles = classifyRoles2e(sidePlayers, positions)
        if (!roles) continue
        for (const [playerId, role] of roles) observations.push({ playerId, role, scheduledStart })
      }
    }
  }
  return observations
}