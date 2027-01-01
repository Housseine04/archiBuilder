import { useMemo, useState } from 'react'
import { decimal, metres } from '../../core/french'
import type { Id, Point, Project, Sheet } from '../../core/types'
import { toProject } from '../../sheets/place'
import { sizeOf } from '../../sheets/record'
import type { Placed } from '../../sheets/types'
import { boxOf as boxAround } from '../../plan/polygon'
import { useDesk, useWorkshop } from '../context'
import { COLOUR } from '../draft/constants'
import { batchesOf, paintBatches, paintGrid } from '../draft/paint'
import { PAPER, pictureOf } from '../draft/picture'
import { toScreen } from '../draft/view'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { Slider } from '../parts/slider'
import { createStore, useStore } from '../store'
import type { Drawer } from './drawer'
import { FingerSwitch } from './finger-switch'
import type { Guest } from './lightbox'
import { createLining, outlineOf } from './lining'
import { clear, paintHandle } from './marks'
import { paintPlaced } from './sheet-picture'
import { Table } from './table'
import { useSheetPicture } from './use-picture'

/** What the sheet can be lined up with: a storey that is drawn, or another sheet that is in its place. */
type Reference = { kind: 'storey'; id: Id; name: string } | { kind: 'sheet'; id: Id; name: string }

/** Strong enough to be read beside the plan. A display choice. */
const OPACITY = 0.8

function referencesOf(project: Project, sheet: Sheet): Reference[] {
  const own = sheet.shows.kind === 'plan' ? sheet.shows.storey : null
  const drawn = new Set(Object.values(project.elements).filter(({ type }) => type !== 'item' && type !== 'room').map(({ storey }) => storey))
  const order = project.storeys[own ?? '']?.order ?? 0
  const storeys = Object.values(project.storeys).filter(({ id }) => drawn.has(id))
    // The nearest storey comes first, and its own plan only when nothing else is there.
    .sort((a, b) => Math.abs(a.order - order) + (a.id === own ? 99 : 0) - Math.abs(b.order - order) - (b.id === own ? 99 : 0))
  const sheets = Object.values(project.sheets).filter(({ id, placed, size, shows }) => id !== sheet.id && placed && size && shows.kind === 'plan')
  return [
    ...storeys.map(({ id, name }) => ({ kind: 'storey' as const, id, name: `Plan dessiné, ${name}` })),
    ...sheets.map(({ id, name }) => ({ kind: 'sheet' as const, id, name: `Feuille ${name}` })),
  ]
}

export const canAlign = (project: Project, sheet: Sheet) => referencesOf(project, sheet).length > 0

const keyOf = ({ kind, id }: Reference) => `${kind}:${id}`

/** Puts a plan over another storey, so that walls and stairs coincide. */
export function Align({ sheet, drawer, onClose }: { sheet: Sheet; drawer: Drawer; onClose(): void }) {
  const project = useDesk((state) => state.project)
  const references = useMemo(() => referencesOf(project, sheet), [project, sheet])
  const [chosen, setChosen] = useState<string | null>(null)
  const reference = references.find((one) => keyOf(one) === chosen) ?? references[0]
  const other = reference?.kind === 'sheet' ? project.sheets[reference.id]! : null
  const close = <button type="button" className="icon-button" aria-label="Revenir sans changer" onClick={onClose}><Icon name="back" /></button>
  if (!reference) {
    return (
      <div className="sheets-align">
        <header className="sheets-header">{close}<h2>Caler la feuille<small>{sheet.name}</small></h2></header>
        <p className="sheets-state">Il n'y a encore rien sur quoi caler cette feuille. Le premier plan donne sa place aux autres.</p>
      </div>
    )
  }
  const pick = references.length > 1
    ? <SelectField label="Caler sur" options={references.map((one) => ({ value: keyOf(one), name: one.name }))} value={keyOf(reference)} onChange={setChosen} />
    : <p className="note">{reference.name}</p>
  return <Lined key={keyOf(reference)} {...{ sheet, drawer, reference, other, close, pick, onClose }} />
}

interface LinedProps {
  sheet: Sheet
  drawer: Drawer
  reference: Reference
  other: Sheet | null
  close: React.ReactNode
  pick: React.ReactNode
  onClose(): void
}

function Lined({ sheet, drawer, reference, other, close, pick, onClose }: LinedProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const rooms = useDesk((state) => state.rooms)
  const size = useMemo(() => sizeOf(sheet.size!), [sheet.size])
  const shown = useSheetPicture(drawer, sheet)
  const shownOther = useSheetPicture(drawer, other)
  const look = useMemo(() => createStore({ opacity: OPACITY }), [])
  const opacity = useStore(look, (state) => state.opacity)
  const { tell, refusal } = useRefusal()

  const below = useMemo(() => {
    if (reference.kind === 'storey') {
      const { marks, box } = pictureOf(project, reference.id, rooms)
      // Where walls meet: what a sheet is lined up with.
      const corners = marks.flatMap((mark): Point[] => (mark.kind === 'line' && mark.ink === 'cut' ? mark.points.map(([x, y]) => [x / PAPER, y / PAPER]) : []))
      return { batches: batchesOf(marks), corners, box: box! }
    }
    return { batches: [], corners: [], box: boxAround(cornersOf(other!.placed!, other!)) }
  }, [project, rooms, reference.kind, reference.id, other])

  const lining = useMemo(() => {
    const { minX, minY, maxX, maxY } = below.box
    // Without a scale, it is first laid as wide as what is there, only to be seen.
    const metresPerPixel = (maxX - minX) / size.width
    const first: Placed = sheet.placed ?? { at: [minX, (minY + maxY) / 2 - (size.height * metresPerPixel) / 2], rotation: 0, metresPerPixel }
    return createLining(size, first, sheet.placed !== undefined, () => below.corners)
    // A change of the project while the sheet is being moved does not put it back.
  }, [sheet.id, size])
  const { placed, pairs, gap, fingerDraws } = useStore(lining.state, (state) => state)

  const guest = useMemo((): Guest => ({
    ...lining.hands,
    box() {
      return boxAround([...cornersOf(lining.state.get().placed, sheet), [below.box.minX, below.box.minY], [below.box.maxX, below.box.maxY]])
    },
    paint(pen, view, room, ratio) {
      clear(pen, room, '#fff')
      const { picture } = shown.get()
      const now = lining.state.get()
      if (picture) paintPlaced(pen, picture, now.placed, view, ratio)
      // What is dark on the sheet becomes green, so that it is not taken for the plan. Then it fades.
      pen.globalCompositeOperation = 'lighten'
      clear(pen, room, COLOUR.accent)
      pen.globalCompositeOperation = 'source-over'
      pen.globalAlpha = 1 - look.get().opacity
      clear(pen, room, COLOUR.sheet)
      pen.globalAlpha = 1
      paintGrid(pen, view, room)
      const { picture: under } = shownOther.get()
      if (other && under) {
        pen.globalCompositeOperation = 'multiply'
        paintPlaced(pen, under, other.placed!, view, ratio)
        pen.globalCompositeOperation = 'source-over'
      }
      paintBatches(pen, below.batches, view, ratio)
      pen.beginPath()
      outlineOf(now.placed, size, view).forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)))
      pen.closePath()
      pen.strokeStyle = COLOUR.accent
      pen.lineWidth = 1
      pen.stroke()
      const isPulled = lining.hands.glass(view) !== null
      for (const { spot } of now.pairs) paintHandle(pen, toScreen(view, toProject(now.placed, size, spot)), isPulled)
    },
  }), [lining, below, size, other])

  const isScaled = sheet.placed !== undefined || pairs.length === 2
  const step = pairs.length === 0
    ? 'Prenez un angle de la feuille, et tirez-le sur le même angle du plan.'
    : pairs.length === 1
      ? "Recommencez loin de là avec un autre angle : la feuille tourne autour du premier."
      : 'La feuille est calée. Un point se reprend en le tirant.'

  return (
    <div className="sheets-align">
      <header className="sheets-header">
        {close}
        <h2>Caler la feuille<small>{sheet.name}</small></h2>
        <FingerSwitch isOn={fingerDraws} onChange={(next) => lining.state.set({ fingerDraws: next })} />
        <button
          type="button" className="button is-main" disabled={!isScaled || placed === sheet.placed} onClick={() => {
            const reason = desk.run(`Calage de ${sheet.name}`, [{ do: 'set', in: 'sheets', id: sheet.id, field: ['placed'], to: placed }])
            tell(reason)
            if (reason === null) onClose()
          }}
        >
          Garder
        </button>
      </header>
      <div className="sheets-desk">
        <Table label="La feuille à tirer sur le plan" guest={guest} stores={[lining.state, shown, shownOther, look]} />
        <section className="sheets-panel" aria-label="Calage">
          {pick}
          <p className="note" role="status">{typeset(step)}</p>
          {refusal}
          {pairs.length === 2 && sheet.placed && (
            <p className={gap > project.settings.tolerance.length ? 'incomplete' : 'note is-quiet'}>{typeset(`Entre ces deux points, la feuille et le plan diffèrent de ${metres(gap)}.`)}</p>
          )}
          {!sheet.placed && <p className="note is-quiet">{typeset(pairs.length === 2 ? `Ces deux points donnent l'échelle : la feuille couvre ${decimal(round(size.width * placed.metresPerPixel))} × ${metres(round(size.height * placed.metresPerPixel))}.` : "Cette feuille n'a pas encore d'échelle. Deux points la donnent.")}</p>}
          <NumberField label="Rotation" unit="deg" value={Math.round(placed.rotation * 100) / 100} onChange={lining.turn} />
          <Slider label="Force de la feuille" value={Math.round(opacity * 100)} min={10} max={100} step={5} text={`${Math.round(opacity * 100)} %`} onChange={(next) => look.set({ opacity: next / 100 })} />
          <button type="button" className="link" disabled={pairs.length === 0 && placed === sheet.placed} onClick={lining.restart}>Recommencer</button>
        </section>
      </div>
    </div>
  )
}

const round = (value: number) => Math.round(value * 100) / 100

const cornersOf = (placed: Placed, { size }: Sheet): Point[] => {
  const { width, height } = sizeOf(size!)
  return ([[0, 0], [width, 0], [width, height], [0, height]] as const).map((spot) => toProject(placed, { width, height }, spot))
}
