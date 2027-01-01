import { useMemo, useState } from 'react'
import type { DrawingStyle, Id } from '../../core/types'
import { useDesk, useShelf, useWorkshop } from '../context'
import { PresentationSwitch } from '../details/presentation'
import { Choice } from '../parts/choice'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { NotDrawn } from './before'
import { SheetView } from './sheet-view'
import { groupsOf, useSheets, type DrawingId } from './sheets'
import { StyleChoices } from './style-choices'
import { StylePicture } from './style-picture'
import { hasManner, hasStyle, isKept, keptFrom, keptStyle, READY, tidied, withKept, withManner, withoutStyle } from './styles'
import './style.css'

const KINDS: Record<string, string> = { Plans: 'Plan', Coupes: 'Coupe', Façades: 'Façade' }

/** The style of the drawings, beside a drawing that follows every choice. `from` is the one that was open. */
export function StyleView({ from, onDraw, onClose }: { from: DrawingId; onDraw(storey: Id | null): void; onClose(): void }) {
  const { desk, shelf } = useWorkshop()
  const project = useDesk((state) => state.project)
  const library = useShelf((state) => state.library)
  const { tell, refusal } = useRefusal()
  const { style } = project.settings
  const mine = keptStyle(library)

  // One drawing of each kind is enough to judge a style.
  const groups = useMemo(() => groupsOf(project).map(({ name, ids }) => ({ name, ids: [ids.includes(from) ? from : ids[0]!] })), [project, from])
  const [kind, setKind] = useState(() => groups.find(({ ids }) => ids.includes(from))?.name ?? groups[0]?.name ?? '')
  const open = (groups.find(({ name }) => name === kind) ?? groups[0])?.ids[0] ?? from
  const known = useSheets(groups, open).get(open)

  function change(next: DrawingStyle): string | null {
    const to = tidied(next)
    if (JSON.stringify(to) === JSON.stringify(style)) return null
    const reason = desk.run('Style des dessins', [{ do: 'settings', field: ['style'], to }])
    tell(reason)
    return reason
  }

  const isMine = style !== undefined && isKept(style, mine?.style)
  const tiles = [
    ...READY.map(({ name, manner }) => ({ name, style: manner, isOn: hasManner(style, manner), to: withManner(style, manner) })),
    ...(mine ? [{ name: mine.name, style: mine.style, isOn: isMine, to: withKept(style, mine.style) }] : []),
  ]
  return (
    <div className="style">
      <section className="style-panel" aria-label="Style des dessins">
        <header>
          <button type="button" className="icon-button" aria-label="Retour aux dessins" onClick={onClose}><Icon name="back" /></button>
          <h2>Style des dessins</h2>
        </header>
        <div className="style-body">
          <PresentationSwitch project={project} run={desk.run} />
          <div className="style-ready" role="group" aria-label="Styles prêts">
            {tiles.map(({ name, style: shown, isOn, to }) => (
              <button key={name} type="button" aria-pressed={isOn} onClick={() => change(to)}><StylePicture style={shown} shown="room" /><span>{name}</span></button>
            ))}
          </div>
          <StyleChoices style={style ?? {}} onChange={(part) => change({ ...style, ...part })} />
        </div>
        {style && hasStyle(style) && (
          <footer>
            {refusal}
            <button type="button" className="button" onClick={() => change(withoutStyle(style))}>Revenir au style d'origine</button>
            <button type="button" className="button" aria-pressed={isMine} onClick={() => (isMine ? shelf.forgetMine(mine!.id) : shelf.keepMine({ ...keptFrom(style), name: mine?.name ?? 'Mon style' }))}>
              {isMine ? <><Icon name="check" />Gardé pour les prochains projets</> : 'Garder pour les prochains projets'}
            </button>
          </footer>
        )}
      </section>
      <section className="style-sheet" aria-label="Aperçu">
        {groups.length > 1 && <Choice label="Dessin montré" options={groups.map(({ name }) => ({ value: name, name: KINDS[name] ?? name }))} value={kind} onChange={setKind} />}
        {known && ('sheet' in known ? <SheetView {...known} /> : <NotDrawn {...known} onDraw={onDraw} />)}
      </section>
    </div>
  )
}
