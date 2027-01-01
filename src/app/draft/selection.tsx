import { useLayoutEffect, useRef, useState } from 'react'
import { find } from '../../core/values'
import type { Element, ElementType, Id } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { useDesk, useWorkshop } from '../context'
import { holeWords } from '../../edit/words'
import { furnishRoom } from '../furnishing'
import { Icon } from '../parts/icons'
import { useStore } from '../store'
import { useBench, useBoard } from './bench'
import { TURN } from './constants'
import type { Easel } from './easel'
import { Sign, type SignName } from './icons'
<<<<<<< ours
import { toScreen, type Size, type Spot } from './view'
import { atFoot, barAt, boxAround, DOCK, type Around } from './where'
=======
import { toScreen, type Size, type Spot, type View } from './view'
import { barAt, besideAll, boxAround, type Around } from './where'
>>>>>>> theirs

/** What can be turned where it stands, without pulling its neighbours. */
const TURNS: readonly ElementType[] = ['item', 'pillar', 'lift', 'footing', 'stair']
/** Between the bar and the choice of the storey, in pixels. */
const AIR = 8

export function SelectionBar({ easel, onValues }: { easel: Easel; onValues(): void }) {
  const { desk } = useWorkshop()
  const { board, tell } = useBench()
  const project = useDesk((state) => state.project)
  const selected = useBoard((state) => state.selected)
  const isDrawing = useBoard((state) => state.isDrawing)
  const hasTool = useBoard((state) => state.tool !== 'select')
<<<<<<< ours
  const hasHole = useBoard((state) => state.hole !== null)
  const hasFigures = useBoard((state) => state.entries.length > 0)
  const { view, size, tip, isBusy, figures } = useStore(easel.state, (state) => state)
=======
  const { view, size, box: drawn, tip, isBusy, figures } = useStore(easel.state, (state) => state)
>>>>>>> theirs
  const box = boxAround(project, selected)
  if (!box || isBusy || isDrawing) return null

  const elements = selected.flatMap((id) => find(project.elements, id) ?? [])
  const [only] = elements.length === 1 && selected.length === 1 ? elements : []
  // A void has no floor to put furniture on.
  const room = only?.type === 'room' && only.use !== 'void' ? only : undefined
  async function furnish(id: Id) {
    const reason = await furnishRoom(desk, id)
    if (reason) tell(reason)
  }
  const around = onScreen(view, box)
  const place = hasTool ? (own: Size) => besideAll(onScreen(view, drawn ?? box), own, size) : (own: Size) => barAt(around, own, size, tip, figures)
  return (
<<<<<<< ours
    <Floating around={hasTool ? null : { left, top, right, bottom }} size={size} tip={tip} figures={figures} foot={hasFigures ? DOCK : 0}>
=======
    <Floating place={place}>
>>>>>>> theirs
      <Act name="Valeurs" onClick={onValues}><Icon name="values" /></Act>
      {room && <Act name="Meubler la pièce" onClick={() => void furnish(room.id)}><Sign name="furnish" /></Act>}
      {flipsOf(only).map(({ what, name, sign }) => <Act key={what} name={name} onClick={() => board.flip(what)}><Sign name={sign} /></Act>)}
      {elements.length > 0 && elements.every(({ type }) => TURNS.includes(type)) && <Act name="Tourner" onClick={() => board.turn(TURN)}><Sign name="turn" /></Act>}
      {elements.length > 0 && !hasHole && <Act name="Dupliquer" onClick={board.duplicate}><Sign name="duplicate" /></Act>}
      <Act name={hasHole ? holeWords(only?.type).remove : 'Supprimer'} onClick={board.remove}><Icon name="remove" /></Act>
    </Floating>
  )
}

function Act({ name, onClick, children }: { name: string; onClick(): void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick}>{children}<span>{name}</span></button>
}

function flipsOf(element: Element | undefined): Array<{ what: 'hinge' | 'side' | 'direction'; name: string; sign: SignName }> {
  if (element?.type === 'opening' && element.kind === 'door') {
    return [...(element.leaf?.double ? [] : [{ what: 'hinge', name: 'Charnière', sign: 'hinge' } as const]), { what: 'side', name: 'Côté', sign: 'side' }]
  }
  if (element?.type === 'stair') return [{ what: 'direction', name: 'Sens', sign: 'flip' }]
  return element?.type === 'wall' ? [{ what: 'side', name: 'Retourner', sign: 'flip' }] : []
}

<<<<<<< ours
interface FloatingProps {
  /** Null while a tool is in hand. */
  around: Around | null
  size: Size
  tip: Spot | null
  figures: readonly Around[]
  /** What is taken along the lower edge of the plan. */
  foot: number
  children: React.ReactNode
}

/** A bar beside what it belongs to, once its size is known. With a tool in hand it stays at the foot of the plan, because the next touch may be beside the last one. */
function Floating({ around, size, tip, figures, foot, children }: FloatingProps) {
=======
function onScreen(view: View, { minX, minY, maxX, maxY }: Box): Around {
  const [[left, top], [right, bottom]] = [toScreen(view, [minX, maxY]), toScreen(view, [maxX, minY])]
  return { left, top, right, bottom }
}

/** A bar beside what it belongs to, once its size is known. With a tool in hand it stands beside the whole plan, because the next touch may be anywhere on it. */
function Floating({ place, children }: { place(own: Size): Spot | null; children: React.ReactNode }) {
>>>>>>> theirs
  const bar = useRef<HTMLDivElement>(null)
  const [own, setOwn] = useState<Size>({ width: 0, height: 0 })
  const [storeys, setStoreys] = useState<Size>()
  useLayoutEffect(() => {
    const { offsetWidth: width, offsetHeight: height } = bar.current!
    if (width !== own.width || height !== own.height) setOwn({ width, height })
    const list = bar.current!.parentElement!.querySelector<HTMLElement>('.draft-storeys')
    const corner = list && { width: size.width - list.offsetLeft + AIR, height: list.offsetTop + list.offsetHeight + AIR }
    if (corner && (corner.width !== storeys?.width || corner.height !== storeys.height)) setStoreys(corner)
  })
<<<<<<< ours
  const [x, y] = around ? barAt(around, own, size, tip, figures, foot, storeys) : atFoot(own, size, foot)
  return <div ref={bar} className="draft-selection" role="toolbar" aria-label="Sélection" style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, visibility: own.width ? 'visible' : 'hidden' }}>{children}</div>
=======
  const at = place(own)
  return <div ref={bar} className="draft-selection" role="toolbar" aria-label="Sélection" style={{ transform: at ? `translate(${Math.round(at[0])}px, ${Math.round(at[1])}px)` : undefined, visibility: own.width && at ? 'visible' : 'hidden' }}>{children}</div>
>>>>>>> theirs
}
