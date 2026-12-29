import type { BanLeverageEntry, DenialPickEntry, GamePlan } from '@fearless-board/shared'
import { banGapPoints } from '@fearless-board/shared'

export function selectBanAdvice(plan: GamePlan, teamId: string, limit = 3): BanLeverageEntry[] {
  return (plan.leverage.get(teamId)?.leverage ?? [])
    .filter(entry => banGapPoints(entry.threatFromOpponent, entry.threatFromOwn) > 2)
    .slice(0, limit)
}

export function selectDenialAdvice(plan: GamePlan, teamId: string, limit = 3): DenialPickEntry[] {
  return (plan.leverage.get(teamId)?.denial ?? []).slice(0, limit)
}