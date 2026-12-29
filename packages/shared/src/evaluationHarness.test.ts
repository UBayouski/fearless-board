import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bootstrapPairedBySeries,
  createModelPickScorer,
  evaluatePickScorers,
  rolePopularityPickScorer,
  type EvaluationRecord,
  type PickModel,
  type PickScorer,
} from './index.ts'

const candidate = (championId: string, roleMeta = 0, roleAllTime = 0, recentGames = 0) => ({
  championId,
  features: { recentGames, played: 0, roleMeta, roleAllTime },
})

const record = (seriesId: string, actualChampionId: string, championIds: string[]): EvaluationRecord => ({
  seriesId,
  gameNumber: 2,
  example: {
    playerId: `player-${seriesId}`,
    role: 'mid',
    seriesDate: '2026-02-01',
    candidates: championIds.map(championId => candidate(championId)),
    actualChampionId,
  },
})

test('pick scorer harness reports known hit rates, misses, likelihood and deciles', () => {
  const examples = [
    record('s1', 'b', ['a', 'b', 'c', 'd']),
    record('s2', 'h', ['e', 'f', 'g', 'h']),
  ]
  const probabilityByChampion = new Map([
    ['a', 0.4], ['b', 0.3], ['c', 0.2], ['d', 0.1],
    ['e', 0.4], ['f', 0.3], ['g', 0.2], ['h', 0.1],
  ])
  const model: PickScorer = {
    name: 'model',
    score: example => example.example.candidates.map(item => {
      const probability = probabilityByChampion.get(item.championId)!
      return { championId: item.championId, score: probability, probability }
    }),
  }
  const partial: PickScorer = {
    name: 'partial',
    score: example => example.example.candidates.slice(0, 3).map((item, index) => ({
      championId: item.championId,
      score: -index,
    })),
  }

  const result = evaluatePickScorers(examples, [model, partial])
  const modelMetrics = result.scorers[0]
  const partialMetrics = result.scorers[1]

  assert.deepEqual(modelMetrics.hits, { top1: 0, top3: 1, top5: 2, top10: 2 })
  assert.deepEqual(modelMetrics.rates, { top1: 0, top3: 50, top5: 100, top10: 100 })
  assert.ok(Math.abs(modelMetrics.meanLogLikelihood! - (Math.log(0.3) + Math.log(0.1)) / 2) < 1e-12)
  assert.deepEqual(modelMetrics.calibration?.slice(1, 5), [
    { label: '10–20%', count: 2, meanPredicted: 10, observedRate: 50 },
    { label: '20–30%', count: 2, meanPredicted: 20, observedRate: 0 },
    { label: '30–40%', count: 2, meanPredicted: 30, observedRate: 50 },
    { label: '40–50%', count: 2, meanPredicted: 40, observedRate: 0 },
  ])
  assert.deepEqual(partialMetrics.hits, { top1: 0, top3: 1, top5: 1, top10: 1 })
  assert.equal(partialMetrics.meanLogLikelihood, null)
  assert.equal(partialMetrics.calibration, null)
})

test('model log-likelihood remains finite when a candidate probability underflows', () => {
  const example = record('s1', 'b', ['a', 'b'])
  example.example.candidates[0].features.recentGames = 1
  const model: PickModel = {
    weights: [1000, 0, 0, 0],
    mean: [0, 0, 0, 0],
    sd: [1, 1, 1, 1],
    meanLogLikelihood: 0,
    iterations: 1,
  }

  const result = evaluatePickScorers([example], [createModelPickScorer(model)])
  const metrics = result.scorers[0]

  assert.equal(metrics.rates.top1, 0)
  assert.equal(metrics.likelihoodSamples, 1)
  assert.equal(metrics.likelihoodMisses, 0)
  assert.equal(metrics.meanLogLikelihood, -1000)
})

test('role popularity uses recent share, all-time tie-break, then candidate order', () => {
  const candidates = [
    candidate('a', 3, 0),
    candidate('e', 2, 2),
    candidate('c', 2, 2),
    candidate('b', 2, 3),
    candidate('d', 2, 2),
  ]
  const examples: EvaluationRecord[] = [
    { ...record('s1', 'b', []), example: { ...record('s1', 'b', []).example, candidates } },
    { ...record('s2', 'e', []), example: { ...record('s2', 'e', []).example, candidates } },
    { ...record('s3', 'a', []), example: { ...record('s3', 'a', []).example, candidates } },
  ]

  const result = evaluatePickScorers(examples, [rolePopularityPickScorer()])

  assert.deepEqual(result.scorers[0].hits, { top1: 1, top3: 3, top5: 3, top10: 3 })
})

test('paired bootstrap resamples unequal-size series reproducibly', () => {
  const championIds = ['a', 'b', 'c', 'd', 'e', 'f']
  const examples = Array.from({ length: 12 }, (_, seriesIndex) => Array.from(
    { length: seriesIndex % 3 + 1 },
    () => record(`s${seriesIndex}`, seriesIndex % 2 === 0 ? 'a' : 'f', championIds),
  )).flat()
  const modelOrder = new Map(championIds.map((championId, index) => [championId, championIds.length - index]))
  const baselineOrder = new Map(['b', 'c', 'd', 'e', 'f', 'a'].map((championId, index) => [championId, championIds.length - index]))
  const model: PickScorer = {
    name: 'model',
    score: example => example.example.candidates.map(item => ({ championId: item.championId, score: modelOrder.get(item.championId)! })),
  }
  const baseline: PickScorer = {
    name: 'baseline',
    score: example => example.example.candidates.map(item => ({ championId: item.championId, score: baselineOrder.get(item.championId)! })),
  }
  const evaluation = evaluatePickScorers(examples, [model, baseline])
  const options = { draws: 2000, seed: 20261229 }

  const first = bootstrapPairedBySeries(evaluation, 'model', 'baseline', 'top5', options)
  const second = bootstrapPairedBySeries(evaluation, 'model', 'baseline', 'top5', options)

  assert.deepEqual(first, second)
  assert.equal(first.series, 12)
  assert.equal(first.picks, 24)
  assert.equal(first.draws, 2000)
  assert.equal(first.seed, 20261229)
  assert.equal(first.difference, 0)
  assert.deepEqual(first.interval, [-58.62068965517241, 62.97979797979789])
  assert.ok(first.interval[0] < first.difference)
  assert.ok(first.interval[1] > first.difference)
})