import type { Opening } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { OPENING_KINDS } from '../options'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { common, setAll, type Some } from './common'
import { directionAt, flipped, isSameSwing, swingsOf } from './door-swing'
import { toKind } from './element-commands'
import { FinishPicker } from './finish'
import { usePanel } from './pages'
import { useRun } from './run'

export function OpeningFields({ openings }: { openings: Some<Opening> }) {
  const run = useRun()
  const { select } = usePanel()
  const wall = useDesk(({ project }) => find(project.elements, openings[0].wall))
  const { tell, refusal } = useRefusal()
  const kind = common(openings, (one) => one.kind)?.value ?? null
  const panels = common(openings, (one) => one.panels ?? null)
  // Uprights that were placed one by one say how many panels there are.
  const isDivided = openings.some((one) => one.mullions !== undefined)
  return (
    <section>
      {openings.length === 1 && wall && <button type="button" className="link" onClick={() => select([wall.id])}>Dans : {wall.name || 'son mur'}</button>}
      <Choice label="Type d'ouverture" options={OPENING_KINDS} value={kind} onChange={(next) => tell(run(OPENING_KINDS.find(({ value }) => value === next)!.name, toKind(openings, next)))} />
      {(kind === 'window' || kind === 'glazed') && !isDivided && (
        <NumberField
          label="Vantaux" value={panels?.value ?? null} unit="count" empty={panels ? undefined : 'divers'} isPlain={!panels?.value}
          onChange={(next) => run(`Vantaux : ${next}`, setAll('elements', openings, ['panels'], next))}
          onClear={() => run('Vantaux : à préciser', setAll('elements', openings, ['panels'], null))}
        />
      )}
      {kind === 'door' && <Swings doors={openings} />}
      {refusal}
    </section>
  )
}

/** How doors open: for one, a picture of each way, turned as on the plan. */
function Swings({ doors }: { doors: Some<Opening> }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [door] = doors
  const give = (label: string, leafOf: (door: Opening) => Opening['leaf']) =>
    tell(run(label, doors.flatMap((one) => setAll('elements', [one], ['leaf'], leafOf(one) ?? null))))
  if (doors.length > 1) {
    const known = doors.some(({ leaf }) => leaf)
    return known && (
      <>
        <button type="button" className="link" onClick={() => give('Charnières inversées', ({ leaf }) => leaf && flipped(leaf, 'hinge'))}>Mettre les charnières de l'autre côté</button>
        <button type="button" className="link" onClick={() => give("Sens d'ouverture", ({ leaf }) => leaf && flipped(leaf, 'side'))}>Ouvrir dans l'autre sens</button>
        {refusal}
      </>
    )
  }
  const direction = directionAt(project, door)
  return (
    <>
      <h4>Ouverture, comme sur le plan</h4>
      <div className="swings" role="group" aria-label="Ouverture de la porte">
        {swingsOf(direction).map(({ leaf, name }) => (
          <button key={name} type="button" aria-label={name} aria-pressed={door.leaf !== undefined && isSameSwing(door.leaf, leaf)} onClick={() => give(name, () => leaf)}>
            <SwingPicture leaf={leaf} direction={direction} />
          </button>
        ))}
      </div>
      {refusal}
    </>
  )
}

/** A door of 28 in a wall, drawn along the axis and then turned. */
function SwingPicture({ leaf: { hinge, side, double }, direction }: { leaf: NonNullable<Opening['leaf']>; direction: number }) {
  const width = double ? 14 : 28
  const leaves = (double ? [1, -1] : [hinge === 'start' ? 1 : -1]).map((way) => `M${-14 * way} 0v${-width}a${width} ${width} 0 0 ${way === 1 ? 1 : 0} ${width * way} ${width}`)
  return (
    <svg viewBox="-34 -34 68 68" aria-hidden="true">
      <g transform={`rotate(${-direction}) scale(1 ${side === 'left' ? 1 : -1})`}>
        <path className="swing-wall" d="M-33 0h19m28 0h19" />
        <path className="swing-leaf" d={leaves.join('')} />
      </g>
    </svg>
  )
}

/** The frames of the windows, or the doors: one, those of a storey or of a façade, or all of them at once. */
export function OpeningFinish({ openings }: { openings: Some<Opening> }) {
  const [first] = openings
  // A passage has neither frame nor leaf.
  if (openings.some(({ kind }) => kind === 'void')) return null
  const isMany = openings.length > 1
  const areDoors = openings.every(({ kind }) => kind === 'door')
  const own = isMany ? 'Celles-ci' : areDoors ? 'Cette porte' : first.kind === 'glazed' ? 'Cette baie' : 'Cette fenêtre'
  return <FinishPicker label={areDoors ? 'Couleur de la porte' : 'Couleur du cadre'} elements={openings} field={['finish']} purpose="frame" own={own} none="Sans finition" />
}
