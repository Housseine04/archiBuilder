import { useEffect, useMemo, useRef } from 'react'
import type { CroquisChoices, CroquisId } from '../../core/types'
import { CROQUIS, TITLES } from '../../croquis/titles'
import { handOf } from '../../croquis/tools'
import { Choice } from '../parts/choice'
import { Icon } from '../parts/icons'
import { createBench } from './bench'
import type { Change, CroquisProps } from './croquis'
import { Exports, Lacks } from './exports'
import { NotesPanel } from './notes-panel'
import { SheetTable } from './sheet-table'
import type { Loaded } from './use-croquis'

interface ReadingProps extends Omit<CroquisProps, 'run' | 'neighbours'> {
  id: CroquisId
  loaded: Loaded | undefined
  choices: CroquisChoices
  change: Change
  isDrawing: boolean
  onOpen(id: CroquisId | null): void
}

/** One croquis, large, with what can be chosen and written on it. */
export function Reading({ id, loaded, project, choices, change, isDrawing, pdf, sheet: ask, onSettings, onOpen }: ReadingProps) {
  const latest = useRef(change)
  latest.current = change
  const bench = useMemo(() => createBench((label, make) => latest.current(label, make)), [])
  const sheet = loaded?.sheet
  useEffect(() => { if (sheet) bench.show(sheet) }, [bench, sheet])

  function key(event: React.KeyboardEvent) {
    if (event.key !== 'Escape') return
    if (bench.state.get().doing.step === 'look') bench.choose(null)
    else bench.cancel()
  }

  return (
    <section className="croquis" aria-label={TITLES[id]} onKeyDown={key}>
      <header>
        <button type="button" className="icon-button" aria-label="Les six croquis" onClick={() => onOpen(null)}><Icon name="back" /></button>
        <Choice<CroquisId> label="Croquis" options={CROQUIS.map((value) => ({ value, name: TITLES[value] }))} value={id} onChange={onOpen} />
        <Exports project={project} ids={[id]} isReady={sheet?.lacks.length === 0} pdf={pdf} sheet={ask} />
      </header>
      <Lacks lacks={sheet?.lacks ?? []} onSettings={onSettings} />
      <div className="croquis-open">
        <div className="croquis-table">
          {loaded && <SheetTable loaded={loaded} hand={handOf(choices)} bench={bench} />}
          {isDrawing && <p className="croquis-drawing" role="status">Dessin en cours</p>}
        </div>
        <aside className="croquis-panel" aria-label="Main, vue et notes">
          {sheet && <NotesPanel project={project} sheet={sheet} choices={choices} bench={bench} change={change} />}
        </aside>
      </div>
    </section>
  )
}
