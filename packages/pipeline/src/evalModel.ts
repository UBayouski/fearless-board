import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CompactPicks, FlexiblePickModel, Manifest, PickFeatures, PickRow, PickScorer, SeriesDraft, SeriesIndexEntry } from '@fearless-board/shared'
import { bootstrapPairedBySeries, createFlexibleModelPickScorer, createModelPickScorer, decodeCompactPicks, evaluatePickScorers, playerGamesPlayedPickScorer, playerRolesAsOf, recentGamesPickScorer, rolePopularityPickScorer, trainPickModel, trainPickModelWithFeatures } from '@fearless-board/shared'
import { addExperimentFeatures, experimentFeatureKeys } from './experimentFeatures.ts'
import { buildPickExamples, type PickExampleRecord } from './model.ts'
import { readPlayerRoleObservations } from './roleHistory.ts'
import { splitWalkForwardMonth } from './walkForward.ts'

const dataDir = resolve(import.meta.dirname, '../../app/public/data')
const sourceDir = process.env.STL_DATA_DIR ?? resolve(import.meta.dirname, '../../../../stl-hackathon-2026-grid-starter')
const splitDate = '2026-01-01'
const seed = 20261229
const draws = 2000
const baseFeatures: (keyof PickFeatures)[] = ['recentGames', 'played', 'roleMeta', 'roleAllTime']
const bootstrapSummary: string[] = []

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

function printTable(title: string, results: ReturnType<typeof evaluatePickScorers>): void {
  console.log(`\n${title}`)
  console.log('Scorer | Picks | Top 1 | Top 3 | Top 5 | Top 10 | Mean log-likelihood')
  for (const scorer of results.scorers) {
    console.log(`${scorer.name} | ${scorer.picks} | ${scorer.hits.top1}/${scorer.picks} (${scorer.rates.top1.toFixed(1)}%) | ${scorer.hits.top3}/${scorer.picks} (${scorer.rates.top3.toFixed(1)}%) | ${scorer.hits.top5}/${scorer.picks} (${scorer.rates.top5.toFixed(1)}%) | ${scorer.hits.top10}/${scorer.picks} (${scorer.rates.top10.toFixed(1)}%) | ${scorer.meanLogLikelihood?.toFixed(5) ?? '—'}`)
  }
  for (const scorer of results.scorers) {
    if (!scorer.calibration) continue
    console.log(`Calibration: ${scorer.name} (predicted / observed candidate-pick rate)`)
    for (const bin of scorer.calibration) {
      console.log(`${bin.label} | ${bin.count} | ${bin.meanPredicted.toFixed(2)}% | ${bin.observedRate.toFixed(2)}%`)
    }
  }
}

function printBootstrap(results: ReturnType<typeof evaluatePickScorers>, challenger: string, baseline: string): void {
  for (const metric of ['top5', 'top10'] as const) {
    const interval = bootstrapPairedBySeries(results, challenger, baseline, metric, { draws, seed })
    const line = `${challenger} minus ${baseline} ${metric}: ${interval.difference.toFixed(2)} pp, 95% CI [${interval.interval[0].toFixed(2)}, ${interval.interval[1].toFixed(2)}]`
    bootstrapSummary.push(line)
    console.log(`${line}, ${interval.series} series/${interval.picks} picks, ${draws} draws, seed ${seed}`)
  }
}

function monthlyFit(records: PickExampleRecord[], featureKeys: (keyof PickFeatures)[], label: string) {
  const evaluation = records.filter(record => record.seriesDate >= splitDate && record.gameNumber >= 2)
  const months = [...new Set(evaluation.map(record => record.seriesDate.slice(0, 7)))].sort()
  const models = new Map<string, FlexiblePickModel>()
  for (const month of months) {
    const { training } = splitWalkForwardMonth(records, month)
    if (training.length === 0) throw new Error(`No training examples before ${month}`)
    const model = trainPickModelWithFeatures(training.map(record => record.example), featureKeys)
    models.set(month, model)
    console.log(`${label} ${month}: train=${training.length}, iterations=${model.iterations}, weights=[${model.weights.map(weight => weight.toFixed(4)).join(', ')}]`)
  }
  const scorer: PickScorer<PickExampleRecord> = {
    name: label,
    score: record => {
      const month = record.seriesDate.slice(0, 7)
      const model = models.get(month)
      if (!model) throw new Error(`No walk-forward model for ${month}`)
      return createFlexibleModelPickScorer<PickExampleRecord>(model, label).score(record)
    },
  }
  return { evaluation, models, scorer }
}

function evaluate(records: PickExampleRecord[], scorer: PickScorer<PickExampleRecord>) {
  return evaluatePickScorers(records, [scorer, rolePopularityPickScorer<PickExampleRecord>()])
}

const manifest = readJson<Manifest>(resolve(dataDir, 'manifest.json'))
const seriesIndex = readJson<SeriesIndexEntry[]>(resolve(dataDir, 'series-index.json'))
const compactPicks = readJson<CompactPicks>(resolve(dataDir, 'picks.json'))
const starts = new Map(seriesIndex.map(series => [series.seriesId, series.scheduledStart]))
const picks: PickRow[] = decodeCompactPicks(compactPicks)
for (const pick of picks) {
  const scheduledStart = starts.get(pick.seriesId)
  if (!scheduledStart) throw new Error(`Pick row of series ${pick.seriesId} has no series-index entry`)
  pick.scheduledStart = scheduledStart
}
const drafts = seriesIndex.map(({ seriesId }) => {
  const path = resolve(dataDir, `${seriesId}.json`)
  if (!existsSync(path)) throw new Error(`Series file is missing: ${path}`)
  return readJson<SeriesDraft>(path)
})

const legacyRoles = new Map(manifest.players.map(player => [player.id, player.role]))
const roleHistory = await readPlayerRoleObservations(sourceDir)
const { examples: allTimeRecords } = buildPickExamples(drafts, picks, legacyRoles)
const { examples: roleRecords } = buildPickExamples(drafts, picks, roleHistory)
const evaluation = roleRecords.filter(record => record.seriesDate >= splitDate && record.gameNumber >= 2)
const pre2026 = allTimeRecords.filter(record => record.seriesDate < splitDate)
if (pre2026.length === 0 || evaluation.length === 0) throw new Error('Empty section 2 training or evaluation set')

const currentModel = trainPickModel(pre2026.map(record => record.example), { shipped: true })
const currentEvaluation = allTimeRecords.filter(record => record.seriesDate >= splitDate && record.gameNumber >= 2)
const currentResults = evaluatePickScorers(currentEvaluation, [
  createModelPickScorer<PickExampleRecord>(currentModel, 'Current model'),
  rolePopularityPickScorer<PickExampleRecord>(),
  playerGamesPlayedPickScorer<PickExampleRecord>(picks, new Map(drafts.map(draft => [draft.seriesId, draft]))),
  recentGamesPickScorer<PickExampleRecord>(),
])
console.log(`Section 1 fit: pre-2026 examples=${pre2026.length}, iterations=${currentModel.iterations}, weights=[${currentModel.weights.map(weight => weight.toFixed(4)).join(', ')}]`)
printTable('Section 1 — Current pre-2026 model and baselines (2026 games 2+, all-time roles)', currentResults)
printBootstrap(currentResults, 'Current model', 'Role popularity')

const rolesByDate = new Map([...new Set(picks.filter(pick => pick.scheduledStart >= splitDate).map(pick => pick.scheduledStart))]
  .map(date => [date, playerRolesAsOf(roleHistory, date)]))
let changedRoles = 0
for (const pick of picks) {
  if (pick.scheduledStart < splitDate) continue
  if ((rolesByDate.get(pick.scheduledStart)?.get(pick.playerId) ?? null) !== (legacyRoles.get(pick.playerId) ?? null)) changedRoles++
}
console.log(`Evaluation set: 2026 games 2+, ${evaluation.length} picks across ${new Set(evaluation.map(record => record.seriesId)).size} series`)
console.log(`2026 role changes, including unknown assignments: ${changedRoles}/${picks.filter(pick => pick.scheduledStart >= splitDate).length} picks`)

const newtonModel = trainPickModelWithFeatures(pre2026.map(record => record.example), baseFeatures)
console.log(`\nNewton correction: pre-2026 fit; examples=${pre2026.length}, iterations=${newtonModel.iterations}, weights=[${newtonModel.weights.map(weight => weight.toFixed(4)).join(', ')}]`)
const newtonResults = evaluate(
  allTimeRecords.filter(record => record.seriesDate >= splitDate && record.gameNumber >= 2),
  createFlexibleModelPickScorer<PickExampleRecord>(newtonModel, 'Corrected Newton, all-time roles'),
)
printTable('Table 1 — Newton fix, original role assignments', newtonResults)

const recordKey = (record: PickExampleRecord) => `${record.seriesId}:${record.gameNumber}:${record.example.playerId}:${record.example.actualChampionId}`
const allTimeKeys = new Set(allTimeRecords.map(recordKey))
const roleKeys = new Set(roleRecords.map(recordKey))
const commonKeys = new Set([...allTimeKeys].filter(key => roleKeys.has(key)))
const commonPre2026 = roleRecords.filter(record => record.seriesDate < splitDate && allTimeKeys.has(recordKey(record)))
const commonAllTimePre2026 = allTimeRecords.filter(record => record.seriesDate < splitDate && commonKeys.has(recordKey(record)))
const commonEvaluation = roleRecords.filter(record => record.seriesDate >= splitDate && record.gameNumber >= 2 && allTimeKeys.has(recordKey(record)))
const allTimeCommonModel = trainPickModelWithFeatures(commonAllTimePre2026.map(record => record.example), baseFeatures)
const asOfModel = trainPickModelWithFeatures(commonPre2026.map(record => record.example), baseFeatures)
console.log(`\nEarlier-game role fit: common training=${commonPre2026.length}, iterations=${asOfModel.iterations}, weights=[${asOfModel.weights.map(weight => weight.toFixed(4)).join(', ')}]`)
console.log(`Common role-comparison evaluation: ${commonEvaluation.length} picks`)
type PairedRoleRecord = PickExampleRecord & { allTimeExample: PickExampleRecord['example'] }
const allTimeByKey = new Map(allTimeRecords.map(record => [recordKey(record), record]))
const pairedRoleEvaluation: PairedRoleRecord[] = commonEvaluation.map(record => ({
  ...record,
  allTimeExample: allTimeByKey.get(recordKey(record))!.example,
}))
const allTimeRoleBase = createFlexibleModelPickScorer<PairedRoleRecord>(allTimeCommonModel, 'Newton, all-time roles')
const allTimeRoleScorer: PickScorer<PairedRoleRecord> = {
  name: allTimeRoleBase.name,
  score: record => allTimeRoleBase.score({ ...record, example: record.allTimeExample }),
}
const asOfRoleScorer = createFlexibleModelPickScorer<PairedRoleRecord>(asOfModel, 'Newton, earlier-game roles')
const roleResults = evaluatePickScorers(pairedRoleEvaluation, [allTimeRoleScorer, asOfRoleScorer, rolePopularityPickScorer<PairedRoleRecord>()])
printTable('Table 2 — Roles from strictly earlier games (matched sample)', roleResults)
printBootstrap(roleResults, 'Newton, earlier-game roles', 'Newton, all-time roles')

const walkForward = monthlyFit(roleRecords, baseFeatures, 'Walk-forward base')
const walkResults = evaluate(walkForward.evaluation, walkForward.scorer)
printTable('Table 3 — Walk-forward monthly training', walkResults)
printBootstrap(walkResults, 'Walk-forward base', 'Role popularity')

const experimentRecords = addExperimentFeatures(roleRecords, picks, drafts)
const qualifying: (keyof PickFeatures)[] = []
for (const [label, key] of Object.entries(experimentFeatureKeys) as [string, keyof PickFeatures][]) {
  const fit = monthlyFit(experimentRecords, [...baseFeatures, key], label)
  const results = evaluatePickScorers(fit.evaluation, [walkForward.scorer, fit.scorer])
  printTable(`Table — Walk-forward base + ${label}`, results)
  printBootstrap(results, label, 'Walk-forward base')
  const baseMetrics = results.scorers.find(scorer => scorer.name === 'Walk-forward base')!
  const metrics = results.scorers.find(scorer => scorer.name === label)!
  const improves = metrics.meanLogLikelihood !== null
    && metrics.meanLogLikelihood > baseMetrics.meanLogLikelihood!
    && metrics.rates.top5 >= baseMetrics.rates.top5
  console.log(`${label} selection: ${improves ? 'kept' : 'not kept'} (top-5 ${metrics.rates.top5.toFixed(1)}% vs ${baseMetrics.rates.top5.toFixed(1)}%; LL ${metrics.meanLogLikelihood?.toFixed(5)} vs ${baseMetrics.meanLogLikelihood?.toFixed(5)})`)
  if (improves) qualifying.push(key)
}

if (qualifying.length > 0) {
  const combinedFit = monthlyFit(experimentRecords, [...baseFeatures, ...qualifying], `Combined ${qualifying.join('+')}`)
  const combinedResults = evaluatePickScorers(combinedFit.evaluation, [walkForward.scorer, combinedFit.scorer, rolePopularityPickScorer<PickExampleRecord>()])
  printTable('Table — Combined qualifying features', combinedResults)
  printBootstrap(combinedResults, combinedFit.scorer.name, 'Walk-forward base')
  printBootstrap(combinedResults, combinedFit.scorer.name, 'Role popularity')
} else {
  console.log('\nNo candidate feature met both selection criteria; the walk-forward base remains the final candidate.')
}

console.log(`\nPaired interval summary: ${bootstrapSummary.join(' | ')}`)