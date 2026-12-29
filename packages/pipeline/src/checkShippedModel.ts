import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CompactPicks, Manifest, SeriesDraft, SeriesIndexEntry } from '@fearless-board/shared'
import { decodeCompactPicks, trainPickModel } from '@fearless-board/shared'
import { buildPickExamples } from './model.ts'

const dataDir = resolve(import.meta.dirname, '../../app/public/data')

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

const manifest = readJson<Manifest>(resolve(dataDir, 'manifest.json'))
const seriesIndex = readJson<SeriesIndexEntry[]>(resolve(dataDir, 'series-index.json'))
const compactPicks = readJson<CompactPicks>(resolve(dataDir, 'picks.json'))
const scheduledStarts = new Map(seriesIndex.map(series => [series.seriesId, series.scheduledStart]))
const picks = decodeCompactPicks(compactPicks)
for (const pick of picks) {
  const scheduledStart = scheduledStarts.get(pick.seriesId)
  if (!scheduledStart) throw new Error(`Pick row of series ${pick.seriesId} has no series-index entry`)
  pick.scheduledStart = scheduledStart
}

const drafts = seriesIndex.map(({ seriesId }) => {
  const path = resolve(dataDir, `${seriesId}.json`)
  if (!existsSync(path)) throw new Error(`Series file is missing: ${path}`)
  return readJson<SeriesDraft>(path)
})
const playerRoles = new Map(manifest.players.map(player => [player.id, player.role]))
const { examples } = buildPickExamples(drafts, picks, playerRoles)
const trainingExamples = examples
  .filter(record => record.seriesDate < '2026-01-01')
  .map(record => record.example)
const model = trainPickModel(trainingExamples, { shipped: true })
const weights = model.weights.map(weight => weight.toFixed(4))

assert.deepEqual(weights, ['0.0953', '0.0740', '1.1834', '0.3983'])
console.log(`Shipped pre-2026 model weights verified from ${trainingExamples.length} examples: [${weights.join(', ')}]`)