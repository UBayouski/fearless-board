import { Fragment, useEffect, useRef, useState, type RefObject } from 'react'
import type { GamePlan, PlayerRef, SeriesDraft, TeamTendencies } from '@fearless-board/shared'
import { pctText, useUi } from '../ui'
import { buildPrepSheetContent, type PrepSheetContent, type PrepSheetHabitChampion, type PrepSheetLanePlayer } from './prepSheetBlocks'
import { opponentChanceText } from './railAdvice'
import './PrepSheet.css'

export function PrepSheet({
  draft,
  plan,
  gameNumber,
  teamId,
  playerMap,
  plannedAsOf,
  tendencies,
  onClose,
}: {
  draft: SeriesDraft
  plan: GamePlan
  gameNumber: number
  teamId: string
  playerMap: ReadonlyMap<string, PlayerRef>
  plannedAsOf?: string
  tendencies: Record<string, TeamTendencies>
  onClose: () => void
}) {
  const { teamMap, championMap } = useUi()
  const [copyStatus, setCopyStatus] = useState('')
  const fallbackText = useRef<HTMLPreElement>(null)
  const paper = useRef<HTMLElement>(null)
  const content = buildPrepSheetContent({
    draft,
    plan,
    gameNumber,
    teamId,
    playerMap,
    plannedAsOf,
    tendencies,
    teamNames: new Map([...teamMap].map(([id, team]) => [id, team.name])),
    championNames: new Map([...championMap].map(([id, champion]) => [id, champion.name])),
  })
  const { text } = content
  const opponentId = draft.teamIds.find(id => id !== teamId) ?? draft.teamIds[1]
  const opponentName = teamMap.get(opponentId)?.name ?? opponentId

  useEffect(() => {
    paper.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const copyText = async () => {
    try {
      const writeText = navigator.clipboard?.writeText
      if (writeText) {
        await writeText.call(navigator.clipboard, text)
        setCopyStatus('Prep sheet copied.')
        return
      }
    } catch {
      // Copy via selection when clipboard permission is unavailable.
    }
    const selection = window.getSelection()
    if (fallbackText.current && selection) {
      const range = document.createRange()
      range.selectNodeContents(fallbackText.current)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    setCopyStatus('Prep sheet selected. Copy it with your keyboard.')
  }

  return (
    <div className="prep-sheet-backdrop">
      <section className="prep-sheet" role="dialog" aria-modal="true" aria-label="Prep sheet">
        <div className="prep-sheet-controls">
          <button type="button" className="ghost" onClick={() => window.print()}>Print</button>
          <button type="button" className="ghost" onClick={() => { void copyText() }}>Copy as text</button>
          <button type="button" className="ghost" onClick={onClose}>Close prep sheet</button>
          <span role="status" aria-live="polite">{copyStatus}</span>
        </div>
        <Paper content={content} draft={draft} plan={plan} opponentName={opponentName} paperRef={paper} />
        <pre className="sr" ref={fallbackText}>{text}</pre>
      </section>
    </div>
  )
}

function Paper({ content, draft, plan, opponentName, paperRef }: {
  content: PrepSheetContent
  draft: SeriesDraft
  plan: GamePlan
  opponentName: string
  paperRef: RefObject<HTMLElement | null>
}) {
  const { header, bans, denial, lanes, habits, burned, footer } = content
  const teamName = (teamId: string) => teamId === header.advisedTeam.teamId ? header.advisedTeam.name : opponentName
  const orderedTeamIds = [header.advisedTeam.teamId, ...draft.teamIds.filter(id => id !== header.advisedTeam.teamId)]
  const paperTitle = header.title.match(/^(Game \d+ prep): (.+?) vs (.+)$/u)

  return (
    <article className="prep-sheet-paper" data-color-scheme="light" style={{ colorScheme: 'light' }} tabIndex={-1} ref={paperRef}>
      <header className="prep-sheet-header">
        <div className="prep-sheet-heading">
          <h1 id="prep-sheet-title">
            {paperTitle
              ? <>{paperTitle[1]}: {paperTitle[2]} <span className="prep-sheet-vs">vs</span> {paperTitle[3]}</>
              : header.title}
          </h1>
          <p className="prep-sheet-meta">
            {header.matchDetails && <span>{header.matchDetails}</span>}
            {header.scoreBefore && <span>series <b>{header.scoreBefore.first}–{header.scoreBefore.second}</b></span>}
            {header.side && <span><SideDot side={header.side.side} />{header.advisedTeam.name} {header.side.side} side</span>}
            <span>advice for <b>{header.advisedTeam.name}</b></span>
            <span>{header.dataDateLabel} <b>{header.dataDate}</b></span>
          </p>
        </div>
        <div className="prep-sheet-burn-count">
          <strong>{header.burnedCount}</strong>
          <span>{header.burnedCount > 0 && header.gameNumber > 1
            ? `champions burned in games 1–${header.gameNumber - 1}`
            : 'no champions burned yet'}</span>
        </div>
      </header>

      <section className="prep-sheet-act" aria-labelledby="prep-sheet-act-title">
        <h2 id="prep-sheet-act-title">Act on this</h2>
        <div className="prep-sheet-act-columns">
          <section>
            <h3>Bans to consider <small>{opponentName} wants it more than you do</small></h3>
            {bans.length === 0
              ? <p className="prep-sheet-empty">No ban stands out.</p>
              : bans.map(entry => (
                <div className="prep-sheet-advice-row prep-sheet-ban-row" key={entry.championId}>
                  <strong className="prep-sheet-champion">{entry.championName}</strong>
                  <strong className="prep-sheet-gap">+{entry.gapPoints} pts</strong>
                  <p><b>{opponentChanceText(opponentName, pctText(entry.threatFromOpponent), null)}</b>
                    {entry.opponentPlayerName && <> ({entry.opponentPlayerName})</>} vs {header.advisedTeam.name} {pctText(entry.threatFromOwn)}</p>
                </div>
              ))}
          </section>
          <section>
            <h3>Picks that also deny <small>take it, and {opponentName} loses it</small></h3>
            {denial.length === 0
              ? <p className="prep-sheet-empty">No denial picks are available.</p>
              : denial.map(entry => (
                <div className="prep-sheet-advice-row prep-sheet-deny-row" key={entry.championId}>
                  <strong className="prep-sheet-champion">{entry.championName}</strong>
                  <p><b>{entry.ownPlayerName} {pctText(entry.ownProbability)}</b> · denies {opponentChanceText(opponentName, pctText(entry.threatFromOpponent), entry.opponentPlayerName)}</p>
                </div>
              ))}
          </section>
        </div>
      </section>

      <section className="prep-sheet-lane-section">
        <h2>Lane by lane <small>five likeliest picks from what each player has not burned</small></h2>
        <table className="prep-sheet-lanes">
          <colgroup><col className="prep-sheet-role-col" /><col /><col className="prep-sheet-mid-col" /><col /></colgroup>
          <thead>
            <tr>
              <th />
              {orderedTeamIds.map(id => (
                <Fragment key={id}>
                  {id === header.advisedTeam.teamId
                    ? <th><SideDot side={sideForTeam(plan, id)} />{teamName(id)}</th>
                    : <th className="prep-sheet-opponent-heading"><SideDot side={sideForTeam(plan, id)} />{teamName(id)}</th>}
                  {id === header.advisedTeam.teamId && <th className="prep-sheet-mid-heading" />}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {lanes.map(lane => (
              <tr key={lane.role}>
                <th scope="row" className="prep-sheet-role">{lane.role}</th>
                <td className="prep-sheet-lane-cell prep-sheet-advised-cell">
                  <LanePlayer teamName={header.advisedTeam.name} player={lane.advised} />
                </td>
                <td className="prep-sheet-mid-cell" aria-hidden="true" />
                <td className="prep-sheet-lane-cell prep-sheet-opponent-cell">
                  <LanePlayer teamName={opponentName} player={lane.opponent} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="prep-sheet-legend"><span className="prep-sheet-tag">B</span> ban list · <span className="prep-sheet-tag">D</span> deny list · <b>*</b> never picked by this player before · left: own past picks not yet burned · line under each player: share of usual picks burned</p>
      </section>

      <Habits habits={habits} />

      <section className="prep-sheet-burned-section">
        <h2>Burned so far <small>{plannedAsPractice(content) ? 'games recorded in practice' : 'bold: the team that won the game'}</small></h2>
        {burned.length === 0
          ? <p>No champions burned yet.</p>
          : <table className="prep-sheet-burned">
            <thead><tr><th>Game</th>{orderedTeamIds.map(id => <th key={id}>{teamName(id)}</th>)}</tr></thead>
            <tbody>{burned.map(game => (
              <tr key={game.gameNumber}>
                <th scope="row">Game {game.gameNumber}</th>
                {orderedTeamIds.map(id => game.teams.find(team => team.teamId === id)).filter((team): team is NonNullable<typeof team> => !!team).map(team => (
                  <td key={team.teamId} className={game.winnerTeamId === team.teamId ? 'prep-sheet-winner' : ''}>
                    {team.picks.length ? team.picks.join(', ') : 'no picks recorded'}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table>}
      </section>

      <section className="prep-sheet-draft-plan">
        <h2>Draft plan <small>{header.advisedTeam.name} picks <i /> first <i /> second · the first team takes pick 1, then two each in turn; the second team takes the last pick</small></h2>
        <table className="prep-sheet-draft-grid">
          <colgroup><col className="prep-sheet-draft-team-col" /><col span={10} /></colgroup>
          <thead>
            <tr><th />
              <th colSpan={3}>Bans 1–3</th><th colSpan={3}>Picks 1–3</th>
              <th colSpan={2}>Bans 4–5</th><th colSpan={2}>Picks 4–5</th>
            </tr>
          </thead>
          <tbody>{orderedTeamIds.map(id => (
            <tr key={id}><th scope="row">{teamName(id)}</th>{Array.from({ length: 10 }, (_, index) => <td className="prep-sheet-box" key={index} aria-label={`${teamName(id)} slot ${index + 1}`} />)}</tr>
          ))}</tbody>
        </table>
        <p className="prep-sheet-priority-line">If they take a priority pick first:</p>
      </section>

      <footer className="prep-sheet-footer"><span>fearless-board.web.app</span><span>{footer}</span></footer>
    </article>
  )
}

function LanePlayer({ teamName, player }: { teamName: string; player: PrepSheetLanePlayer | null }) {
  if (!player) return <div className="prep-sheet-lane-player"><span className="prep-sheet-mobile-team">{teamName}</span><p>No player in this role.</p></div>
  const burned = Math.round(player.burnedShare * 100)
  return (
    <div className="prep-sheet-lane-player">
      <span className="prep-sheet-mobile-team">{teamName}</span>
      <div className="prep-sheet-player-line">
        <b className="prep-sheet-player-name">{player.playerName}</b>
        <span>{player.left} left · {burned}% of usual picks burned</span>
      </div>
      {(player.substitute || player.limitedHistory) && <p className="prep-sheet-player-flags">{[player.substitute && 'substitute', player.limitedHistory && 'limited history'].filter(Boolean).join(' · ')}</p>}
      <div className="prep-sheet-meter" aria-label={`${burned}% of usual picks burned`}><i style={{ width: `${burned}%` }} /></div>
      {player.picks.length > 0
        ? <div className="prep-sheet-picks">{player.picks.map((pick, index) => (
          <div className="prep-sheet-pick" key={pick.championId}>
            <span className={index === 0 ? 'prep-sheet-pick-name prep-sheet-pick-top' : 'prep-sheet-pick-name'}>
              {pick.championName}{pick.newToPlayer && <sup title="Never picked by this player before">*</sup>}
            </span>
            <span className="prep-sheet-pick-detail"><b>{pctText(pick.probability)}</b>
              {pick.onBanList && <span className="prep-sheet-tag" title="Ban list">B</span>}
              {pick.onDenyList && <span className="prep-sheet-tag" title="Deny list">D</span>}
            </span>
          </div>
        ))}</div>
        : <p className="prep-sheet-no-forecast">No forecasts available.</p>}
    </div>
  )
}

function Habits({ habits }: { habits: PrepSheetContent['habits'] }) {
  return (
    <section className="prep-sheet-habits">
      <h2>How {habits.teamName} drafts as the series goes on <small><span className="prep-sheet-habits-date">{habits.dateLine ?? ''}</span>{habits.dateLine && ' · '}struck through: burned in this series</small></h2>
      {habits.status !== 'available'
        ? <p>{habits.message}</p>
        : <>
          <table className="prep-sheet-habit-table">
            <thead><tr><th>Game</th><th>Most banned</th><th>Most common first pick</th><th>Picks new to the player</th></tr></thead>
            <tbody>{habits.byGame.map(bucket => bucket.message
              ? <tr key={bucket.game}><th scope="row">{bucket.label}</th><td colSpan={3}>{bucket.message}</td></tr>
              : <tr key={bucket.game} className={bucket.game === '3-5' ? 'prep-sheet-late' : undefined}>
                <th scope="row">{bucket.game === '3-5' ? 'Games 3–5' : `Game ${bucket.game}`} <small>{bucket.games} games</small></th>
                <td><HabitList items={bucket.bans} /></td>
                <td><HabitList items={bucket.firstPicks} />{bucket.firstPicks.length > 0 && bucket.firstPicks.every(entry => entry.burned) && <strong> · all burned</strong>}</td>
                <td>{bucket.newPicks.count} of {bucket.newPicks.of} picks</td>
              </tr>)}</tbody>
          </table>
          <div className="prep-sheet-habit-lines">
            <p><b>Phase 1 bans</b> ({habits.games} games): <HabitList items={habits.phase1Bans} /></p>
            <p><b>Phase 2 bans</b> ({habits.games} games): <HabitList items={habits.phase2Bans} /></p>
            <p><b>First pick</b> going first ({habits.firstPicksWhenFirstGames} games): <FirstPickList items={habits.firstPicksWhenFirst} /> · going second ({habits.firstPicksWhenSecondGames} games): <FirstPickList items={habits.firstPicksWhenSecond} /></p>
          </div>
        </>}
    </section>
  )
}

function HabitList({ items }: { items: PrepSheetHabitChampion[] }) {
  if (items.length === 0) return <>—</>
  return <>{items.map((entry, index) => (
    <Fragment key={entry.championId}>{index > 0 && ', '}{entry.burned ? <s>{entry.championName}</s> : <b>{entry.championName}</b>} {entry.count}</Fragment>
  ))}</>
}

function FirstPickList({ items }: { items: PrepSheetHabitChampion[] }) {
  if (items.length === 0) return <>—</>
  const unburned = items.filter(entry => !entry.burned)
  const burned = items.length - unburned.length
  if (unburned.length === 0) return <>{items.length === 5 ? 'all five usual picks burned' : `all ${items.length} usual picks burned`}</>
  return <><HabitList items={unburned} />{burned > 0 && ` · other ${burned} burned`}</>
}

function SideDot({ side }: { side: 'blue' | 'red' | null | undefined }) {
  return side ? <i className={`prep-sheet-side-dot ${side}`} aria-hidden="true" /> : null
}

function sideForTeam(plan: GamePlan, teamId: string): 'blue' | 'red' | null {
  return plan.game.sides.blue === teamId ? 'blue' : plan.game.sides.red === teamId ? 'red' : null
}

function plannedAsPractice(content: PrepSheetContent): boolean {
  return content.header.scoreBefore === null
}