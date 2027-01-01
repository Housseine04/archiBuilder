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
import { toScreen, type Size, type Spot, type View } from './view'
import { barAt, besideAll, boxAround, DOCK, type Around } from './where'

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
  const hasHole = useBoard((state) => state.hole !== null)
  const foot = useBoard((state) => (state.entries.length > 0 ? DOCK : 0))
  const { view, size, box: drawn, tip, isBusy, figures } = useStore(easel.state, (state) => state)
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
  const place: FloatingProps['place'] = (own, storeys) => (hasTool ? besideAll(onScreen(view, drawn ?? box), own, size, foot) : barAt(around, own, size, tip, figures, foot, storeys))
  return (
    <Floating size={size} place={place}>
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

function onScreen(view: View, { minX, minY, maxX, maxY }: Box): Around {
  const [[left, top], [right, bottom]] = [toScreen(view, [minX, maxY]), toScreen(view, [maxX, minY])]
  return { left, top, right, bottom }
}

interface FloatingProps {
  size: Size
  /** Where a bar of some size goes, clear of the list of the storeys once it is measured. Null when there is no room for it. */
  place(own: Size, storeys: Size | undefined): Spot | null
  children: React.ReactNode
}

/** A bar beside what it belongs to, once its size is known. With a tool in hand it stands beside the whole plan, because the next touch may be anywhere on it. */
function Floating({ size, place, children }: FloatingProps) {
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
  const at = place(own, storeys)
  return <div ref={bar} className="draft-selection" role="toolbar" aria-label="Sélection" style={{ transform: at ? `translate(${Math.round(at[0])}px, ${Math.round(at[1])}px)` : undefined, visibility: own.width && at ? 'visible' : 'hidden' }}>{children}</div>
}
