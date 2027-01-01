import { useMemo, useState } from 'react'
import { metres } from '../../core/french'
import type { Id, Project, Sheet } from '../../core/types'
import { measured, toProject } from '../../sheets/place'
import { nextLabel, recorded, scaleFrom, sizeOf, type Meaning } from '../../sheets/record'
import { useDesk, useWorkshop } from '../context'
import { read, tooLarge } from '../number'
import { Choice } from '../parts/choice'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { Switch } from '../parts/switch'
import { TextField } from '../parts/text-field'
import { signedText } from './differences'
import { Keypad } from './keypad'
import type { Places } from './reading'

type Kind = 'dimension' | 'area' | 'level'
type Measures = 'length' | 'levels' | 'total'

const KINDS = [{ value: 'dimension', name: 'Cote' }, { value: 'area', name: 'Surface' }, { value: 'level', name: 'Niveau' }] as const
const MEASURES = [{ value: 'length', name: 'Une longueur' }, { value: 'levels', name: 'Une hauteur entre niveaux' }, { value: 'total', name: 'Un total de cotes' }] as const
/** What the written name of each kind is, and its unit. */
const ASKED: Record<Kind, { label: string; unit: string }> = {
  dimension: { label: 'Cote écrite', unit: 'm' }, area: { label: 'Surface écrite', unit: 'm²' }, level: { label: 'Niveau écrit', unit: 'm' },
}

/** One figure of the sheet: what it says, and what it is about. It is kept as it is written. */
export function FigureForm({ sheet, at, onDone }: { sheet: Sheet; at: Places; onDone(note: Id | null): void }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const hasEnds = at.length === 2
  const [kind, setKind] = useState<Kind>('dimension')
  const [text, setText] = useState('')
  const [measures, setMeasures] = useState<Measures>('length')
  const [label, setLabel] = useState(() => nextLabel(project))
  const [from, setFrom] = useState<Id | null>(null)
  const [to, setTo] = useState<Id | null>(null)
  const [parts, setParts] = useState<readonly Id[]>([])
  const [room, setRoom] = useState<Id | null>(() => nearestRoom(project, sheet, at))
  const [level, setLevel] = useState<Id | null>(null)
  const [givesScale, setGivesScale] = useState(hasEnds && !sheet.placed)
  const { tell, refusal } = useRefusal()

  const levels = useMemo(() => Object.values(project.levels).map(({ id, name }) => ({ value: id, name })), [project.levels])
  const rooms = useMemo(() => roomsOf(project, sheet), [project, sheet])
  const others = Object.values(project.dimensions).filter((one) => one.sheet === sheet.id)
  const value = read(text.replace(/,$/, ''))
  const onSheet = hasEnds && sheet.placed ? measured(sheet.placed.metresPerPixel, at) : null

  function meaning(): Meaning | string {
    if (kind === 'area') return room ? { kind: 'area', room } : 'Choisissez la pièce.'
    if (kind === 'level') return level ? { kind: 'level', level } : 'Choisissez le niveau.'
    if (measures === 'levels') return from && to ? { kind: 'levels', from, to } : 'Choisissez les deux niveaux.'
    if (measures === 'total') return parts.length > 0 ? { kind: 'total', parts: [...parts] } : 'Choisissez les cotes dont ce total est la somme.'
    return { kind: 'length', label }
  }

  function record() {
    const isLevel = kind === 'level'
    if (value === null) return tell('Il faut un nombre, par exemple 2,40.')
    if (value <= 0 && !isLevel) return tell('Il faut une valeur supérieure à zéro.')
    // An area may be larger than any length.
    const slip = kind === 'area' ? null : tooLarge(value, 'm')
    if (slip) return tell(slip)
    const about = meaning()
    if (typeof about === 'string') return tell(about)
    const id = crypto.randomUUID()
    const commands = recorded(project, { id, sheet: sheet.id, value, text, at }, about)
    if ('refused' in commands) return tell(commands.refused)
    const scale = kind === 'dimension' && hasEnds && givesScale ? scaleFrom(project, { id, sheet: sheet.id, value, at, measures: { kind: 'length', label } }) : []
    const reason = desk.run(`${ASKED[kind].label} sur ${sheet.name}`, [...commands, ...scale])
    tell(reason)
    if (reason === null) onDone(kind === 'dimension' ? id : null)
  }

  return (
    <section className="sheets-form" aria-label="Un chiffre de la feuille">
      <header><h2>{hasEnds ? 'Une cote de la feuille' : 'Un chiffre de la feuille'}</h2><button type="button" className="icon-button" aria-label="Fermer" onClick={() => onDone(null)}><Icon name="close" /></button></header>
      <div className="sheets-scroll">
        <div>
          <Choice<Kind> label="Ce que dit ce chiffre" options={KINDS} value={kind} onChange={(next) => { setKind(next); tell(null) }} />
          <Keypad label={ASKED[kind].label} unit={ASKED[kind].unit} text={text} isSigned={kind === 'level'} onChange={(next) => { setText(next); tell(null) }} onEnter={record} />
        </div>
        <div>
          {onSheet !== null && kind === 'dimension' && (
            <p className="note is-quiet">Mesuré sur la feuille : {metres(onSheet)}{value !== null && value > 0 && `, écart ${signedText(onSheet - value)}`}</p>
          )}
          {kind === 'dimension' && (
            <>
              <SelectField<Measures> label="Mesure" options={MEASURES} value={measures} onChange={setMeasures} />
              {measures === 'length' && <TextField label="Nom" value={label} onChange={(next) => { if (next) setLabel(next); return next ? null : 'Il faut un nom.' }} />}
              {measures === 'levels' && (levels.length > 1
                ? <><SelectField label="Du niveau" options={levels} value={from} onChange={setFrom} /><SelectField label="Au niveau" options={levels} value={to} onChange={setTo} /></>
                : <p className="note is-quiet">Il faut d'abord deux niveaux dans le projet.</p>)}
              {measures === 'total' && (others.length > 0
                ? (
                  <ul className="sheets-parts" aria-label="Cotes additionnées">
                    {others.map(({ id, value: size, measures: of }) => (
                      <li key={id}><button type="button" role="checkbox" aria-checked={parts.includes(id)} onClick={() => setParts(parts.includes(id) ? parts.filter((one) => one !== id) : [...parts, id])}><i /><span>{of.kind === 'length' ? of.label : 'Cote'}</span><span className="figure">{metres(size)}</span></button></li>
                    ))}
                  </ul>
                )
                : <p className="note is-quiet">Notez d'abord les cotes dont il est la somme.</p>)}
              {hasEnds && <Switch label="Donne l'échelle de la feuille" isOn={givesScale} onChange={setGivesScale} />}
            </>
          )}
          {kind === 'area' && (rooms.length > 0
            ? <SelectField label="Pièce" options={rooms} value={room} onChange={setRoom} />
            : <p className="note is-quiet">Il faut d'abord placer une pièce sur le plan.</p>)}
          {kind === 'level' && (levels.length > 0
            ? <SelectField label="Niveau" options={levels} value={level} onChange={setLevel} />
            : <p className="note is-quiet">Il faut d'abord un niveau dans le projet.</p>)}
        </div>
      </div>
      <footer>{refusal}<button type="button" className="button is-main" disabled={text === ''} onClick={record}>Noter</button></footer>
    </section>
  )
}

/** The rooms of the storey that the sheet shows, or all of them under the name of their storey. */
function roomsOf(project: Project, { shows }: Sheet) {
  const storey = shows.kind === 'plan' ? shows.storey : null
  return Object.values(project.elements)
    .filter((element) => element.type === 'room' && (storey === null || element.storey === storey))
    .map(({ id, name, storey: of }) => ({ value: id, name: name || 'Sans nom', ...(storey === null && { group: project.storeys[of]?.name ?? '' }) }))
}

/** On a sheet that is in its place, the room whose name is nearest to the figure. */
function nearestRoom(project: Project, { shows, size, placed }: Sheet, at: Places): Id | null {
  if (shows.kind !== 'plan' || !size || !placed) return null
  const [x, y] = toProject(placed, sizeOf(size), at[0])
  const rooms = Object.values(project.elements).filter((element) => element.type === 'room' && element.storey === shows.storey)
  const away = (room: (typeof rooms)[number]) => (room.type === 'room' ? Math.hypot(room.at[0] - x, room.at[1] - y) : Infinity)
  return [...rooms].sort((a, b) => away(a) - away(b))[0]?.id ?? null
}
