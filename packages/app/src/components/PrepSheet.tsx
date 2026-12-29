import { useRef, useState } from 'react'
import type { GamePlan, SeriesDraft, TeamTendencies } from '@fearless-board/shared'
import { useUi } from '../ui'
import { buildPrepSheetBlocks } from './prepSheetBlocks'
import './PrepSheet.css'

export function PrepSheet({
  draft,
  plan,
  gameNumber,
  teamId,
  asOf,
  tendencies,
  onClose,
}: {
  draft: SeriesDraft
  plan: GamePlan
  gameNumber: number
  teamId: string
  asOf: string
  tendencies: Record<string, TeamTendencies>
  onClose: () => void
}) {
  const { teamMap, championMap } = useUi()
  const [copyStatus, setCopyStatus] = useState('')
  const content = useRef<HTMLElement>(null)
  const blocks = buildPrepSheetBlocks({
    draft,
    plan,
    gameNumber,
    teamId,
    asOf,
    tendencies,
    teamNames: new Map([...teamMap].map(([id, team]) => [id, team.name])),
    championNames: new Map([...championMap].map(([id, champion]) => [id, champion.name])),
  })
  const text = blocks.map(block => [block.title, ...block.lines].join('\n')).join('\n\n')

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
    if (content.current && selection) {
      const range = document.createRange()
      range.selectNodeContents(content.current)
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
        <article className="prep-sheet-content" ref={content}>
          <div className="prep-sheet-grid">
            {blocks.map((block, index) => (
              <section key={block.id} className={`prep-sheet-block${index === 0 ? ' prep-sheet-title' : ''}`}>
                <h2>{block.title}</h2>
                {block.lines.map((line, lineIndex) => <p key={`${block.id}-${lineIndex}`}>{line}</p>)}
              </section>
            ))}
          </div>
        </article>
      </section>
    </div>
  )
}