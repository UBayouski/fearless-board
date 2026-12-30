import type { BanLeverageEntry, DenialPickEntry, GamePlan, ThreatHit } from '@fearless-board/shared'
import { banGapPoints } from '@fearless-board/shared'

export function selectBanAdvice(plan: GamePlan, teamId: string, limit = 3): BanLeverageEntry[] {
  return (plan.leverage.get(teamId)?.leverage ?? [])
    .filter(entry => banGapPoints(entry.threatFromOpponent, entry.threatFromOwn) > 2)
    .slice(0, limit)
}

export function selectDenialAdvice(plan: GamePlan, teamId: string, limit = 3): DenialPickEntry[] {
  return (plan.leverage.get(teamId)?.denial ?? []).slice(0, limit)
}

export function likeliestHit(hits: ThreatHit[]): ThreatHit | null {
  return hits.reduce<ThreatHit | null>((best, hit) => !best || hit.probability > best.probability ? hit : best, null)
}

export function opponentChanceText(teamName: string, chance: string, playerName: string | null | undefined): string {
  return `${teamName} ${chance}${playerName ? ` (${playerName})` : ''}`
}