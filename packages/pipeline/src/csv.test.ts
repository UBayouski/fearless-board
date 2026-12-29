import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parseCSV } from './csv.ts'

test('parseCSV trims player and team names, but leaves unrelated fields unchanged', () => {
  const directory = mkdtempSync(join(tmpdir(), 'fearless-csv-'))
  const file = join(directory, 'names.csv')
  writeFileSync(file, [
    'player_name,team_name,team1_name,team2_name,character_name,character_id,player_id',
    '"Loki ","Team A ","Team A ","Team B ","Champion Name ","char-1 ","player-1 "',
  ].join('\n'))

  try {
    const [row] = parseCSV<Record<string, string>>(file)
    assert.deepEqual(row, {
      player_name: 'Loki',
      team_name: 'Team A',
      team1_name: 'Team A',
      team2_name: 'Team B',
      character_name: 'Champion Name ',
      character_id: 'char-1 ',
      player_id: 'player-1 ',
    })
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})