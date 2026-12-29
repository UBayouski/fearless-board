import type { Role } from './types.ts'

export interface PlayerRoleObservation {
  playerId: string
  role: Role
  scheduledStart: string
}

export function playerRolesAsOf(observations: readonly PlayerRoleObservation[], date: string): Map<string, Role | null> {
  const counts = new Map<string, Map<Role, number>>()
  const ordered = [...observations].sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
  for (const observation of ordered) {
    if (observation.scheduledStart >= date) continue
    let playerCounts = counts.get(observation.playerId)
    if (!playerCounts) {
      playerCounts = new Map()
      counts.set(observation.playerId, playerCounts)
    }
    playerCounts.set(observation.role, (playerCounts.get(observation.role) ?? 0) + 1)
  }

  const roles = new Map<string, Role | null>()
  for (const [playerId, playerCounts] of counts) {
    let bestRole: Role | null = null
    let bestCount = 0
    for (const [role, count] of playerCounts) {
      if (count > bestCount) {
        bestRole = role
        bestCount = count
      }
    }
    roles.set(playerId, bestRole)
  }
  return roles
}