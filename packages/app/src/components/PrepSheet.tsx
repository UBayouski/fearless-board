import { useRef, useState } from 'react'
import type { GamePlan, PlayerRef, SeriesDraft, TeamTendencies } from '@fearless-board/shared'
import { useUi } from '../ui'
import { buildPrepSheetContent } from './prepSheetBlocks'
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
  const { sections, text } = content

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
      <section className="prep-sheet" aria-label="Prep sheet">
        <div className="prep-sheet-controls">
          <button type="button" className="ghost" onClick={() => window.print()}>Print</button>
          <button type="button" className="ghost" onClick={() => { void copyText() }}>Copy as text</button>
          <button type="button" className="ghost" onClick={onClose}>Close prep sheet</button>
          <span role="status" aria-live="polite">{copyStatus}</span>
        </div>
        <article className="prep-sheet-content">
          <div className="prep-sheet-grid">
            {sections.map((block, index) => (
              <section key={block.id} className={`prep-sheet-block${index === 0 ? ' prep-sheet-title' : ''}`}>
                {block.title && <h2>{block.title}</h2>}
                {block.lines.map((line, lineIndex) => <p key={`${block.id}-${lineIndex}`}>{line}</p>)}
              </section>
            ))}
          </div>
        </article>
        <pre className="sr" ref={fallbackText}>{text}</pre>
      </section>
    </div>
  )
}