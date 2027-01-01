import type { CroquisChoices, CroquisId } from '../../core/types'
import { withHand } from '../../croquis/choices'
import { FIELD } from '../../croquis/sketch'
import { toSheet } from '../../croquis/spots'
import { CROQUIS, TITLES } from '../../croquis/titles'
import { handOf } from '../../croquis/tools'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import type { Change, CroquisProps } from './croquis'
import { Exports, Lacks } from './exports'
import { TOOLS } from './look-choices'
import type { Loaded } from './use-croquis'

interface BoardProps extends Omit<CroquisProps, 'run' | 'neighbours'> {
  all: ReadonlyMap<CroquisId, Loaded>
  choices: CroquisChoices
  change: Change
  onOpen(id: CroquisId): void
}

/** The six at once, as they would be pinned on a wall. */
export function Board({ project, all, choices, change, pdf, sheet, onSettings, onOpen }: BoardProps) {
  const { tell, refusal } = useRefusal()
  const lacks = [...all.values()][0]?.sheet.lacks
  return (
    <section className="croquis" aria-label="Croquis de conception">
      <header>
        <h2>Croquis de conception</h2>
        <Choice label="Main" options={TOOLS} value={handOf(choices).tool} onChange={(tool) => tell(change('Main des croquis', (all) => withHand(all, { tool })))} />
        <Exports project={project} ids={CROQUIS} isReady={lacks?.length === 0} pdf={pdf} sheet={sheet} />
      </header>
      {refusal}
      <Lacks lacks={lacks ?? []} onSettings={onSettings} />
      <ul className="croquis-board">
        {CROQUIS.map((id) => (
          <li key={id}>
            <button type="button" aria-label={TITLES[id]} onClick={() => onOpen(id)}><Picture loaded={all.get(id)} /></button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A croquis with its notes, without the sheet around it. */
function Picture({ loaded }: { loaded: Loaded | undefined }) {
  return <svg viewBox={`0 0 ${FIELD.width} ${FIELD.height}`}>{loaded && <Cut loaded={loaded} {...FIELD} />}</svg>
}

function Cut({ loaded: { sheet, url }, width, height }: { loaded: Loaded; width: number; height: number }) {
  const [left, top] = toSheet(sheet, [0, height])
  return (
    <svg width={width} height={height} viewBox={`${left} ${top} ${width * sheet.scale} ${height * sheet.scale}`}>
      <image href={url} width={sheet.width} height={sheet.height} />
      {sheet.notes.map(({ id, leader, written }) => <g key={id} dangerouslySetInnerHTML={{ __html: leader + written }} />)}
    </svg>
  )
}
