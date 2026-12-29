// Model training: builds examples, trains, and evaluates the pick model.
// Extracted from index.ts per docs/refactor.md section 5.

import type { SeriesDraft, Role, PickRow, PickModel, PickExample, PlayerRoleObservation } from '@fearless-board/shared'
import { pickFeatures, trainPickModel, pickLikelihoods, burnedChampions, playerPool, crediblePool, roleContextAsOf, playerRolesAsOf } from '@fearless-board/shared'

interface SeriesMeta {
  allChampionIds: Set<string>
  rolePicks45: Map<Role, Map<string, number>>
  rolePicksAll: Map<Role, Map<string, number>>
  totalRole45: Map<Role, number>
  totalRoleAll: Map<Role, number>
}

export interface TrainingResult {
  evalModel: PickModel
  finalModel: PickModel
  modelGroups: ModelGroup[]
  testMeanLL: number
  seriesMeta: Map<string, SeriesMeta>
}

export interface ModelGroup {
  name: string
  picks: number
  model: { top1: number; top3: number; top5: number; top10: number }
  gamesPlayed: { top1: number; top3: number; top5: number; top10: number }
}

export interface PickExampleRecord {
  example: PickExample
  seriesId: string
  seriesDate: string
  gameNumber: number
  priorGames: number
  teamId: string
}

export function buildPickExamples(
  drafts: SeriesDraft[],
  allPicks: PickRow[],
  roleSource: ReadonlyMap<string, Role | null> | readonly PlayerRoleObservation[],
): { examples: PickExampleRecord[]; seriesMeta: Map<string, SeriesMeta> } {
  const picksByPlayer = new Map<string, PickRow[]>()
  for (const pick of allPicks) {
    let list = picksByPlayer.get(pick.playerId)
    if (!list) {
      list = []
      picksByPlayer.set(pick.playerId, list)
    }
    list.push(pick)
  }
  for (const [, list] of picksByPlayer) {
    list.sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
  }

  const seriesMeta = new Map<string, SeriesMeta>()
  const examples: PickExampleRecord[] = []

  for (const draft of drafts) {
    const seriesDate = draft.scheduledStart
    const playerRole = Array.isArray(roleSource)
      ? playerRolesAsOf(roleSource, seriesDate)
      : roleSource as ReadonlyMap<string, Role | null>
    const context = roleContextAsOf(allPicks, playerRole, seriesDate)
    const allChampionIds = new Set(context.championsSeen)

    if (allChampionIds.size < 80) {
      seriesMeta.set(draft.seriesId, { allChampionIds, rolePicks45: new Map(), rolePicksAll: new Map(), totalRole45: new Map(), totalRoleAll: new Map() })
      continue
    }

    const rolePicks45Map = new Map<Role, Map<string, number>>()
    const rolePicksAllMap = new Map<Role, Map<string, number>>()
    const totalRole45Map = new Map<Role, number>()
    const totalRoleAllMap = new Map<Role, number>()

    for (const role of ['top', 'jungle', 'mid', 'bot', 'support'] as Role[]) {
      const counts = context.roleCounts[role]
      if (!counts) continue
      const p45 = new Map<string, number>()
      const pAll = new Map<string, number>()
      for (const [championId, [n45, nAll]] of Object.entries(counts.champions)) {
        if (n45 > 0) p45.set(championId, n45)
        if (nAll > 0) pAll.set(championId, nAll)
      }
      rolePicks45Map.set(role, p45)
      rolePicksAllMap.set(role, pAll)
      totalRole45Map.set(role, counts.total45)
      totalRoleAllMap.set(role, counts.totalAll)
    }

    seriesMeta.set(draft.seriesId, { allChampionIds, rolePicks45: rolePicks45Map, rolePicksAll: rolePicksAllMap, totalRole45: totalRole45Map, totalRoleAll: totalRoleAllMap })

    for (const game of draft.games) {
      const burned = burnedChampions(draft.games, game.gameNumber)

      for (const pick of game.picks) {
        const role = playerRole.get(pick.playerId)
        if (!role) continue

        const meta = seriesMeta.get(draft.seriesId)
        if (!meta) continue

        const candidates = pickFeatures(
          pick.playerId,
          seriesDate,
          allPicks,
          burned,
          meta.rolePicks45.get(role) ?? new Map(),
          meta.rolePicksAll.get(role) ?? new Map(),
          meta.totalRole45.get(role) ?? 0,
          meta.totalRoleAll.get(role) ?? 0,
          allChampionIds,
        )

        if (candidates.length === 0) continue

        const playerPicks = picksByPlayer.get(pick.playerId) ?? []
        let priorGames = 0
        for (const priorPick of playerPicks) {
          if (priorPick.scheduledStart < seriesDate) priorGames++
        }

        examples.push({
          example: {
            playerId: pick.playerId,
            role,
            seriesDate,
            candidates,
            actualChampionId: pick.championId,
          },
          seriesId: draft.seriesId,
          seriesDate,
          gameNumber: game.gameNumber,
          priorGames,
          teamId: pick.teamId,
        })
      }
    }
  }

  return { examples, seriesMeta }
}

/** Prints the hit rates of the model and of the ranking by games played, one block per group. */
export function printModelGroups(groups: ModelGroup[]): void {
  for (const g of groups) {
    console.log(`  ${g.name} (${g.picks} picks):`)
    console.log(`    Model       — Top 1: ${g.model.top1}%, Top 3: ${g.model.top3}%, Top 5: ${g.model.top5}%, Top 10: ${g.model.top10}%`)
    console.log(`    Games played — Top 1: ${g.gamesPlayed.top1}%, Top 3: ${g.gamesPlayed.top3}%, Top 5: ${g.gamesPlayed.top5}%, Top 10: ${g.gamesPlayed.top10}%`)
  }
}

export function trainAndEvaluate(
  drafts: SeriesDraft[],
  allPicks: PickRow[],
  playerRole: ReadonlyMap<string, Role | null>,
  splitDate: string,
): TrainingResult {
  console.log('Building pick likelihood model...')
  const { examples: allExamplesList, seriesMeta } = buildPickExamples(drafts, allPicks, playerRole)

  // Split examples at the split date
  const trainExamples = allExamplesList.filter(e => e.seriesDate < splitDate).map(e => e.example)
  const evalExamples = allExamplesList.filter(e => e.seriesDate >= splitDate)

  console.log(`  Training examples: ${trainExamples.length}`)
  console.log(`  Evaluation examples: ${evalExamples.length}`)

  const draftsById = new Map(drafts.map(draft => [draft.seriesId, draft]))

  // Train model on pre-2026 data
  console.log('  Training model...')
  const evalModel = trainPickModel(trainExamples, { shipped: true })
  console.log(`  Weights: [${evalModel.weights.map(w => w.toFixed(4)).join(', ')}]`)
  console.log(`  Training log-likelihood: ${evalModel.meanLogLikelihood.toFixed(4)} (${evalModel.iterations} iterations)`)

  // Evaluate model on 2026+ data
  function evaluateModelOnExamples(model: PickModel, examples: typeof evalExamples) {
    const groups: ModelGroup[] = []

    type GroupFilter = (e: typeof evalExamples[0]) => boolean
    const groupDefs: { name: string; filter: GroupFilter }[] = [
      { name: 'all', filter: () => true },
      { name: 'games 2+', filter: e => e.gameNumber >= 2 },
      { name: 'games 2+, 20+ prior games', filter: e => e.gameNumber >= 2 && e.priorGames >= 20 },
    ]

    for (const { name, filter } of groupDefs) {
      const filtered = examples.filter(filter)
      if (filtered.length === 0) continue

      let top1 = 0, top3 = 0, top5 = 0, top10 = 0
      let gpTop1 = 0, gpTop3 = 0, gpTop5 = 0, gpTop10 = 0

      for (const item of filtered) {
        const { example } = item

        // Model evaluation
        const likelihoods = pickLikelihoods(model, example.candidates)
        const actualRank = likelihoods.findIndex(l => l.championId === example.actualChampionId) + 1

        if (actualRank >= 1 && actualRank <= 1) top1++
        if (actualRank >= 1 && actualRank <= 3) top3++
        if (actualRank >= 1 && actualRank <= 5) top5++
        if (actualRank >= 1 && actualRank <= 10) top10++

        // Games played evaluation: use playerPool + crediblePool (board's ranking)
        const pool = playerPool(allPicks, example.playerId, example.seriesDate)
        const series = draftsById.get(item.seriesId)
        if (series) {
          const game = series.games.find(g => g.gameNumber === item.gameNumber)
          if (game) {
            const burned = burnedChampions(series.games, game.gameNumber)
            const { credible: cred } = crediblePool(pool, burned)
            const gpRank = cred.findIndex((e) => e.championId === example.actualChampionId) + 1

            if (gpRank >= 1 && gpRank <= 1) gpTop1++
            if (gpRank >= 1 && gpRank <= 3) gpTop3++
            if (gpRank >= 1 && gpRank <= 5) gpTop5++
            if (gpRank >= 1 && gpRank <= 10) gpTop10++
          }
        }
      }

      const n = filtered.length
      const pct = (v: number) => Math.round(v / n * 1000) / 10

      groups.push({
        name,
        picks: n,
        model: { top1: pct(top1), top3: pct(top3), top5: pct(top5), top10: pct(top10) },
        gamesPlayed: { top1: pct(gpTop1), top3: pct(gpTop3), top5: pct(gpTop5), top10: pct(gpTop10) },
      })
    }

    return groups
  }

  const modelGroups = evaluateModelOnExamples(evalModel, evalExamples)

  console.log('\n  Model evaluation (2026+ games):')
  printModelGroups(modelGroups)

  // Train final model on all data
  console.log('\n  Training final model on all data...')
  const allExamples = allExamplesList.map(e => e.example)
  console.log(`  All examples: ${allExamples.length}`)
  const finalModel = trainPickModel(allExamples, { shipped: true })
  console.log(`  Final weights: [${finalModel.weights.map(w => w.toFixed(4)).join(', ')}]`)
  console.log(`  Final log-likelihood: ${finalModel.meanLogLikelihood.toFixed(4)} (${finalModel.iterations} iterations)`)

  // Compute test log-likelihood
  let testLL = 0
  let testLLCount = 0
  for (const item of evalExamples) {
    const likelihoods = pickLikelihoods(evalModel, item.example.candidates)
    const actual = likelihoods.find(l => l.championId === item.example.actualChampionId)
    if (actual) {
      testLL += Math.log(actual.probability)
      testLLCount++
    }
  }
  const testMeanLL = testLLCount > 0 ? testLL / testLLCount : 0
  console.log(`\n  Test log-likelihood: ${testMeanLL.toFixed(4)} (${testLLCount} examples)`)

  return { evalModel, finalModel, modelGroups, testMeanLL, seriesMeta }
}
