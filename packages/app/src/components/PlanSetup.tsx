import { useMemo, useState } from 'react'
import type { Role, TeamRef } from '@fearless-board/shared'
import { ROLES } from '../ui'
import type { PlanningSetupData } from '../planningSetup'
import { defaultRosterForTeam, rolePlayersForTeam } from '../planningSetup'
import './PlanSetup.css'

export interface PlannedSetup {
  teamIds: [string, string]
  playerIds: string[]
  seriesLength: 3 | 5
  asOf: string
}

export function PlanSetup({
  data,
  onStart,
  onCancel,
}: {
  data: PlanningSetupData
  onStart: (setup: PlannedSetup) => void
  onCancel: () => void
}) {
  const initialTeams = data.defaultTeams ?? [data.teams[0]?.id ?? '', data.teams.find(team => team.id !== data.teams[0]?.id)?.id ?? '']
  const [teamIds, setTeamIds] = useState<[string, string]>(initialTeams)
  const [rosters, setRosters] = useState<[string[], string[]]>(() => [
    defaultRosterForTeam(data, initialTeams[0]),
    defaultRosterForTeam(data, initialTeams[1]),
  ])
  const [seriesLength, setSeriesLength] = useState<3 | 5>(3)
  const selectedPlayers = [...rosters[0], ...rosters[1]]
  const validRosters = selectedPlayers.length === 10 && selectedPlayers.every(Boolean) && new Set(selectedPlayers).size === 10
  const canStart = teamIds[0] !== '' && teamIds[1] !== '' && teamIds[0] !== teamIds[1] && validRosters

  const teamsByName = useMemo(() => [...data.teams].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), [data.teams])

  const chooseTeam = (side: 0 | 1, teamId: string) => {
    const replacement = teamIds[1 - side] === teamId ? data.teams.find(team => team.id !== teamId)?.id ?? '' : null
    setTeamIds(current => {
      const next = [...current] as [string, string]
      next[side] = teamId
      if (replacement !== null) next[1 - side] = replacement
      return next
    })
    setRosters(current => {
      const next = [...current] as [string[], string[]]
      next[side] = defaultRosterForTeam(data, teamId)
      if (replacement !== null) next[1 - side] = defaultRosterForTeam(data, replacement)
      return next
    })
  }

  const choosePlayer = (side: 0 | 1, roleIndex: number, playerId: string) => {
    setRosters(current => {
      const next = [...current] as [string[], string[]]
      next[side] = [...next[side]]
      next[side][roleIndex] = playerId
      return next
    })
  }

  const teamSection = (side: 0 | 1, team: TeamRef) => (
    <fieldset className="plan-team" key={side}>
      <legend>{team.name}</legend>
      <label>
        Team {side === 0 ? 'A' : 'B'}
        <select autoFocus={side === 0} aria-label={`Team ${side === 0 ? 'A' : 'B'}`} value={teamIds[side]} onChange={event => chooseTeam(side, event.target.value)}>
          {teamsByName.map(option => <option key={option.id} value={option.id} disabled={option.id === teamIds[1 - side]}>{option.name}</option>)}
        </select>
      </label>
      <div className="plan-roles">
        {ROLES.map((role: Role, roleIndex) => {
          const players = rolePlayersForTeam(data, teamIds[side], role)
          return (
            <label key={role}>
              {role}
              <select
                aria-label={`${team.name} ${role} player`}
                value={rosters[side][roleIndex] ?? ''}
                onChange={event => choosePlayer(side, roleIndex, event.target.value)}
              >
                <option value="" disabled>Select player</option>
                {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
              </select>
            </label>
          )
        })}
      </div>
    </fieldset>
  )

  return (
    <section className="plan-setup" aria-labelledby="plan-setup-title">
      <div className="plan-setup-heading">
        <div>
          <h2 id="plan-setup-title">Plan a new series</h2>
          <p>Choose the teams and role-ordered rosters. Data up to {data.asOf}.</p>
        </div>
        <button type="button" className="ghost" onClick={onCancel}>Back to series</button>
      </div>
      <form onSubmit={event => {
        event.preventDefault()
        if (canStart) onStart({ teamIds, playerIds: [...rosters[0], ...rosters[1]], seriesLength, asOf: data.asOf })
      }}>
        <div className="plan-teams">
          {teamIds.map((teamId, side) => teamSection(side as 0 | 1, data.teams.find(team => team.id === teamId) ?? { id: teamId, name: teamId }))}
        </div>
        <label className="plan-length">
          Series length
          <select aria-label="Series length" value={seriesLength} onChange={event => setSeriesLength(Number(event.target.value) as 3 | 5)}>
            <option value={3}>Best of 3</option>
            <option value={5}>Best of 5</option>
          </select>
        </label>
        {!validRosters && <p className="plan-error" role="status">Choose ten different players, one for each role on both teams.</p>}
        <button type="submit" className="primary" disabled={!canStart}>Start planning</button>
      </form>
    </section>
  )
}