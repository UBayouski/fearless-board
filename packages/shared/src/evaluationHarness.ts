import type { FlexiblePickModel } from './model.ts'
import type { PickExample, PickModel, PickRow, SeriesDraft } from './types.ts'
import { burnedChampions, crediblePool, playerPool } from './rules.ts'

export interface EvaluationRecord {
  example: PickExample
  seriesId: string
  gameNumber: number
}

export interface ScoredCandidate {
  championId: string
  score: number
  tieBreaker?: number
  probability?: number
  logProbability?: number
}

export interface PickScorer<T extends EvaluationRecord = EvaluationRecord> {
  name: string
  score(record: T): readonly ScoredCandidate[]
}

export interface ScorerMetrics {
  name: string
  picks: number
  hits: { top1: number; top3: number; top5: number; top10: number }
  rates: { top1: number; top3: number; top5: number; top10: number }
  meanLogLikelihood: number | null
  likelihoodSamples: number
  likelihoodMisses: number
  calibration: CalibrationDecile[] | null
}

export interface CalibrationDecile {
  label: string
  count: number
  meanPredicted: number
  observedRate: number
}

interface ScorerOutcome {
  top1: boolean
  top3: boolean
  top5: boolean
  top10: boolean
}

export interface PickEvaluation {
  scorers: ScorerMetrics[]
  seriesOutcomes: Map<string, Map<string, ScorerOutcome[]>>
}

export interface PairedBootstrapResult {
  metric: 'top5' | 'top10'
  model: string
  baseline: string
  series: number
  picks: number
  draws: number
  seed: number
  difference: number
  interval: [number, number]
}

const rankCutoffs = { top1: 1, top3: 3, top5: 5, top10: 10 } as const
type HitMetric = keyof typeof rankCutoffs

const percentage = (numerator: number, denominator: number) => denominator === 0 ? 0 : numerator / denominator * 100

export function createModelPickScorer<T extends EvaluationRecord>(model: PickModel, name = 'Current model'): PickScorer<T> {
  return {
    name,
    score: record => {
      const featureKeys = ['recentGames', 'played', 'roleMeta', 'roleAllTime'] as const
      const logits = record.example.candidates.map(candidate => featureKeys.reduce((score, key, index) => {
        const standardized = (candidate.features[key] - model.mean[index]) / model.sd[index]
        return score + model.weights[index] * standardized
      }, 0))
      const maxLogit = Math.max(...logits)
      const logNormalizer = maxLogit + Math.log(logits.reduce((sum, logit) => sum + Math.exp(logit - maxLogit), 0))
      return record.example.candidates.map((candidate, index) => {
        const logProbability = logits[index] - logNormalizer
        const probability = Math.exp(logProbability)
        return {
          championId: candidate.championId,
          score: probability,
          probability,
          logProbability,
        }
      })
    },
  }
}

export function createFlexibleModelPickScorer<T extends EvaluationRecord>(model: FlexiblePickModel, name: string): PickScorer<T> {
  return {
    name,
    score: record => {
      const logits = record.example.candidates.map(candidate => model.featureKeys.reduce((score, key, index) => {
        const standardized = ((candidate.features[key] ?? 0) - model.mean[index]) / model.sd[index]
        return score + model.weights[index] * standardized
      }, 0))
      const maxLogit = Math.max(...logits)
      const logNormalizer = maxLogit + Math.log(logits.reduce((sum, logit) => sum + Math.exp(logit - maxLogit), 0))
      return record.example.candidates.map((candidate, index) => {
        const logProbability = logits[index] - logNormalizer
        const probability = Math.exp(logProbability)
        return { championId: candidate.championId, score: probability, probability, logProbability }
      })
    },
  }
}

export function rolePopularityPickScorer<T extends EvaluationRecord>(name = 'Role popularity'): PickScorer<T> {
  return {
    name,
    score: record => record.example.candidates.map(candidate => ({
      championId: candidate.championId,
      score: candidate.features.roleMeta,
      tieBreaker: candidate.features.roleAllTime,
    })),
  }
}

export function recentGamesPickScorer<T extends EvaluationRecord>(name = 'Recent games'): PickScorer<T> {
  return {
    name,
    score: record => record.example.candidates.map(candidate => ({
      championId: candidate.championId,
      score: candidate.features.recentGames,
    })),
  }
}

export function playerGamesPlayedPickScorer<T extends EvaluationRecord>(
  picks: readonly PickRow[],
  drafts: ReadonlyMap<string, SeriesDraft>,
  name = 'Player games played',
): PickScorer<T> {
  return {
    name,
    score: record => {
      const draft = drafts.get(record.seriesId)
      if (!draft) throw new Error(`Missing series ${record.seriesId} for games-played scorer`)
      const burned = burnedChampions(draft.games, record.gameNumber)
      const pool = playerPool(picks, record.example.playerId, record.example.seriesDate)
      const credible = crediblePool(pool, burned).credible
      const candidateIds = new Set(record.example.candidates.map(candidate => candidate.championId))
      return credible
        .filter(entry => candidateIds.has(entry.championId))
        .map((entry, index) => ({ championId: entry.championId, score: -index }))
    },
  }
}

export function evaluatePickScorers<T extends EvaluationRecord>(
  records: readonly T[],
  scorers: readonly PickScorer<T>[],
): PickEvaluation {
  const names = new Set<string>()
  for (const scorer of scorers) {
    if (names.has(scorer.name)) throw new Error(`Duplicate scorer name: ${scorer.name}`)
    names.add(scorer.name)
  }

  const seriesOutcomes = new Map<string, Map<string, ScorerOutcome[]>>()
  const scorersByName = new Map(scorers.map(scorer => [scorer.name, scorer]))
  const counters = new Map(scorers.map(scorer => [scorer.name, {
    hits: { top1: 0, top3: 0, top5: 0, top10: 0 },
    logLikelihood: 0,
    likelihoodSamples: 0,
    likelihoodMisses: 0,
    probabilityScored: false,
    calibration: Array.from({ length: 10 }, (_, index) => ({
      label: `${index * 10}–${(index + 1) * 10}%`,
      count: 0,
      predictedSum: 0,
      observed: 0,
    })),
  }]))

  for (const record of records) {
    let series = seriesOutcomes.get(record.seriesId)
    if (!series) {
      series = new Map(scorers.map(scorer => [scorer.name, []]))
      seriesOutcomes.set(record.seriesId, series)
    }

    for (const scorer of scorers) {
      const rawScores = scorer.score(record)
      const candidatePositions = new Map(record.example.candidates.map((candidate, index) => [candidate.championId, index]))
      const seen = new Set<string>()
      for (const candidate of rawScores) {
        if (!candidatePositions.has(candidate.championId)) {
          throw new Error(`${scorer.name} scored unknown candidate ${candidate.championId}`)
        }
        if (seen.has(candidate.championId)) throw new Error(`${scorer.name} scored duplicate candidate ${candidate.championId}`)
        if (!Number.isFinite(candidate.score)) throw new Error(`${scorer.name} returned a non-finite score`)
        if (candidate.logProbability !== undefined && !Number.isFinite(candidate.logProbability)) {
          throw new Error(`${scorer.name} returned a non-finite log probability`)
        }
        seen.add(candidate.championId)
      }

      const ranked = [...rawScores].sort((a, b) =>
        b.score - a.score || (b.tieBreaker ?? 0) - (a.tieBreaker ?? 0) ||
        candidatePositions.get(a.championId)! - candidatePositions.get(b.championId)!,
      )
      const actualRank = ranked.findIndex(candidate => candidate.championId === record.example.actualChampionId) + 1
      const outcome: ScorerOutcome = {
        top1: actualRank > 0 && actualRank <= rankCutoffs.top1,
        top3: actualRank > 0 && actualRank <= rankCutoffs.top3,
        top5: actualRank > 0 && actualRank <= rankCutoffs.top5,
        top10: actualRank > 0 && actualRank <= rankCutoffs.top10,
      }
      series.get(scorer.name)!.push(outcome)

      const counter = counters.get(scorer.name)!
      for (const metric of Object.keys(rankCutoffs) as HitMetric[]) {
        if (outcome[metric]) counter.hits[metric]++
      }

      const hasProbability = rawScores.some(candidate => candidate.probability !== undefined)
      if (hasProbability) {
        if (rawScores.some(candidate => candidate.probability === undefined || candidate.probability < 0 || candidate.probability > 1)) {
          throw new Error(`${scorer.name} must return valid probabilities for every ranked candidate`)
        }
        const probabilitySum = rawScores.reduce((sum, candidate) => sum + candidate.probability!, 0)
        if (Math.abs(probabilitySum - 1) > 1e-8) throw new Error(`${scorer.name} probabilities must sum to 1`)
        counter.probabilityScored = true
        const actual = rawScores.find(candidate => candidate.championId === record.example.actualChampionId)
        if (actual) {
          counter.logLikelihood += actual.logProbability ?? Math.log(actual.probability!)
          counter.likelihoodSamples++
        } else {
          counter.likelihoodMisses++
        }

        for (const candidate of rawScores) {
          const probability = candidate.probability!
          const binIndex = Math.min(9, Math.floor(probability * 10))
          const bin = counter.calibration[binIndex]
          bin.count++
          bin.predictedSum += probability
          if (candidate.championId === record.example.actualChampionId) bin.observed++
        }
      }
    }
  }

  const metrics = scorers.map(scorer => {
    const counter = counters.get(scorer.name)!
    const picks = records.length
    return {
      name: scorer.name,
      picks,
      hits: counter.hits,
      rates: {
        top1: percentage(counter.hits.top1, picks),
        top3: percentage(counter.hits.top3, picks),
        top5: percentage(counter.hits.top5, picks),
        top10: percentage(counter.hits.top10, picks),
      },
      meanLogLikelihood: counter.probabilityScored
        ? counter.likelihoodSamples > 0 ? counter.logLikelihood / counter.likelihoodSamples : null
        : null,
      likelihoodSamples: counter.likelihoodSamples,
      likelihoodMisses: counter.likelihoodMisses,
      calibration: counter.probabilityScored
        ? counter.calibration.map(bin => ({
          label: bin.label,
          count: bin.count,
          meanPredicted: bin.count ? percentage(bin.predictedSum, bin.count) : 0,
          observedRate: bin.count ? percentage(bin.observed, bin.count) : 0,
        }))
        : null,
    }
  })

  for (const series of seriesOutcomes.values()) {
    for (const scorer of scorersByName.values()) {
      if (!series.has(scorer.name)) series.set(scorer.name, [])
    }
  }

  return { scorers: metrics, seriesOutcomes }
}

export function bootstrapPairedBySeries(
  evaluation: PickEvaluation,
  model: string,
  baseline: string,
  metric: 'top5' | 'top10',
  options: { draws: number; seed: number },
): PairedBootstrapResult {
  const seriesIds = [...evaluation.seriesOutcomes.keys()].sort()
  if (seriesIds.length === 0) throw new Error('Cannot bootstrap an empty evaluation')
  if (!Number.isInteger(options.draws) || options.draws < 1) throw new Error('Bootstrap draws must be a positive integer')
  if (!Number.isInteger(options.seed) || options.seed < 0 || options.seed > 0xffffffff) throw new Error('Bootstrap seed must be an unsigned 32-bit integer')

  const groups = seriesIds.map(seriesId => {
    const scores = evaluation.seriesOutcomes.get(seriesId)!
    const modelOutcomes = scores.get(model)
    const baselineOutcomes = scores.get(baseline)
    if (!modelOutcomes || !baselineOutcomes || modelOutcomes.length !== baselineOutcomes.length) {
      throw new Error(`Unpaired outcomes for series ${seriesId}`)
    }
    return { modelOutcomes, baselineOutcomes }
  })
  const picks = groups.reduce((sum, group) => sum + group.modelOutcomes.length, 0)
  const hit = (outcome: ScorerOutcome) => outcome[metric]
  const totalHits = (key: 'modelOutcomes' | 'baselineOutcomes') => groups.reduce(
    (sum, group) => sum + group[key].filter(outcome => hit(outcome)).length,
    0,
  )
  const difference = (percentage(totalHits('modelOutcomes'), picks) - percentage(totalHits('baselineOutcomes'), picks))

  let state = options.seed >>> 0
  const random = () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = state
    value = Math.imul(value ^ value >>> 15, value | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }

  const differences: number[] = []
  for (let draw = 0; draw < options.draws; draw++) {
    let modelHits = 0
    let baselineHits = 0
    let sampledPicks = 0
    for (let sample = 0; sample < groups.length; sample++) {
      const group = groups[Math.floor(random() * groups.length)]
      sampledPicks += group.modelOutcomes.length
      modelHits += group.modelOutcomes.filter(outcome => hit(outcome)).length
      baselineHits += group.baselineOutcomes.filter(outcome => hit(outcome)).length
    }
    differences.push(percentage(modelHits, sampledPicks) - percentage(baselineHits, sampledPicks))
  }
  differences.sort((a, b) => a - b)
  const percentile = (p: number) => {
    const position = (differences.length - 1) * p
    const lower = Math.floor(position)
    const upper = Math.ceil(position)
    return differences[lower] + (differences[upper] - differences[lower]) * (position - lower)
  }

  return {
    metric,
    model,
    baseline,
    series: groups.length,
    picks,
    draws: options.draws,
    seed: options.seed,
    difference,
    interval: [percentile(0.025), percentile(0.975)],
  }
}