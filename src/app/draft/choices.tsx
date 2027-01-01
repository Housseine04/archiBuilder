import { useEffect, useState } from 'react'
import { find } from '../../core/values'
import type { Element, ElementType, Height, Id, Opening, Param } from '../../core/types'
import type { Choices, ToolId } from '../../edit/types'
import { useDesk } from '../context'
import { useBench, useBoard, type Missing } from './bench'
import { Chosen } from './chosen'
import { unknownFrom, UNKNOWN } from './choosing'
import { AssemblySlot, CheckSlot, FigureSlot, HeightSlot, LevelSlot, Need, ToggleSlot, useMissing, ValueSlot } from './fields'
import { LineSign, Sign } from './icons'
import { ItemChoices } from './item-choices'
import { RoomChoices } from './room-choices'
import { TOOLS } from './tools'

const NEEDED: Partial<Record<ToolId, Missing[]>> = {
  wall: ['assemblies', 'levels'], slab: ['assemblies', 'levels'], roof: ['assemblies', 'levels'], stair: ['levels'],
}

type Choose = (change: Partial<Choices>) => void
type Of<T extends ElementType> = Extract<Element, { type: T }>

/** A field of the elements of one type, to find what they share. */
const of = <T extends ElementType>(type: T, pick: (element: Of<T>) => Param) => (element: Element) => (element.type === type ? pick(element as Of<T>) : undefined)
const heightsOf = <T extends ElementType>(type: T, pick: (element: Of<T>) => Height) => (element: Element) => (element.type === type ? pick(element as Of<T>) : undefined)

/** What the next element will be. Everything can still wait, except what the drawing itself cannot do without. */
export function ChoiceBar() {
  const { board } = useBench()
  const tool = useBoard((state) => state.tool)
  const choices = useBoard((state) => state.choices)
  const storey = useBoard((state) => state.storey)
  const level = useDesk(({ project }) => find(project.storeys, storey ?? '')?.level ?? null)
  const missing = useMissing(NEEDED[tool] ?? [])
  const choose: Choose = (change) => board.choose(change)
  return (
    <div className="draft-choices" role="group" aria-label={`Choix : ${TOOLS.find(({ id }) => id === tool)!.name}`}>
      {missing ? <Need what={missing} /> : level && <Fields key={tool} tool={tool} choices={choices} level={level} choose={choose} />}
    </div>
  )
}

function Fields({ tool, choices, level, choose }: { tool: ToolId; choices: Choices; level: Id; choose: Choose }) {
  switch (tool) {
    case 'wall': return <WallChoices wall={choices.wall} level={level} choose={choose} />
    case 'opening': return <OpeningChoices opening={choices.opening} choose={choose} />
    case 'slab': return <PlateChoices label="Dessus" plate={choices.slab} level={level} onChange={(slab) => choose({ slab })} />
    case 'roof': return <PlateChoices label="Dessus" plate={choices.roof} level={null} onChange={(roof) => choose({ roof })} />
    case 'stair': return <StairChoices stair={choices.stair} level={level} choose={choose} />
    case 'railing': return <RailingChoices railing={choices.railing} choose={choose} />
    case 'pillar': {
      const { width, depth } = choices.pillar
      return (
        <>
          <ValueSlot label="Largeur" unit="m" value={width} onChange={(next) => choose({ pillar: { width: next, depth } })} />
          <ValueSlot label="Profondeur" unit="m" value={depth} onChange={(next) => choose({ pillar: { width, depth: next } })} />
        </>
      )
    }
    case 'footing': return <FigureSlot label="Hauteur" unit="m" param={choices.footing.depth} paramOf={of('footing', ({ depth }) => depth)} onChange={(depth) => choose({ footing: { depth } })} />
    case 'room': return <RoomChoices room={choices.room} onChange={(room) => choose({ room })} />
    case 'item': return <ItemChoices item={choices.item} onChange={(item) => choose({ item })} />
    case 'select': return <Chosen />
    case 'lift': case 'section': return <p className="draft-chosen">Rien à choisir d’avance pour cet outil.</p>
  }
}

const LINES = (['left', 'centre', 'right'] as const).map((value) => ({
  value, sign: <LineSign line={value} />, name: { left: 'Le tracé suit la face gauche', centre: 'Le tracé suit le milieu', right: 'Le tracé suit la face droite' }[value],
}))

function WallChoices({ wall, level, choose }: { wall: Choices['wall']; level: Id; choose: Choose }) {
  // Until the architect says how high it goes, a wall waits for its top.
  const start = (assembly: Id): Choices['wall'] => ({ assembly, line: 'centre', external: false, base: { level }, top: unknownFrom(level) })
  const set = (change: Partial<NonNullable<Choices['wall']>>) => { if (wall) choose({ wall: { ...wall, ...change } }) }
  return (
    <>
      <AssemblySlot value={wall?.assembly ?? null} onChange={(assembly) => choose({ wall: wall ? { ...wall, assembly } : start(assembly) })} />
      {wall && (
        <>
          <ToggleSlot label="Tracé" options={LINES} value={wall.line} onChange={(line) => set({ line })} />
          <CheckSlot label="Extérieur" isOn={wall.external} onChange={(external) => set({ external })} />
          <HeightSlot label="Bas" height={wall.base} heightOf={heightsOf('wall', ({ base }) => base)} onChange={(base) => set({ base })} />
          <HeightSlot label="Haut" height={wall.top} heightOf={heightsOf('wall', ({ top }) => top)} onChange={(top) => set({ top })} />
        </>
      )}
    </>
  )
}

const KINDS = [
  { value: 'window', name: 'Fenêtre' }, { value: 'door', name: 'Porte' }, { value: 'glazed', name: 'Baie' }, { value: 'void', name: 'Passage' },
] as const

/** A new door has a leaf, which the architect can turn before or after it is placed. */
const LEAF: NonNullable<Opening['leaf']> = { hinge: 'start', side: 'left' }

function OpeningChoices({ opening, choose }: { opening: Choices['opening']; choose: Choose }) {
  const { kind, width, height, sill, leaf, panels } = opening
  const set = (change: Partial<Choices['opening']>) => choose({ opening: { ...opening, ...change } })
  const same = (pick: (opening: Opening) => Param) => of('opening', (other) => (other.kind === kind ? pick(other) : UNKNOWN))
  const door = leaf ?? LEAF
  function take(next: Opening['kind']) {
    const { leaf: _, panels: __, ...rest } = opening
    // What was given for one kind of opening says nothing about another one.
    if (next !== kind) choose({ opening: { ...rest, kind: next, width: UNKNOWN, height: UNKNOWN, sill: UNKNOWN, ...(next === 'door' && { leaf: door }) } })
  }
  return (
    <>
      <ToggleSlot label="Type d'ouverture" options={KINDS} value={kind} onChange={take} />
      <FigureSlot label="Largeur" unit="m" param={width} paramOf={same((other) => other.width)} onChange={(next) => set({ width: next })} />
      <FigureSlot label="Hauteur" unit="m" param={height} paramOf={same((other) => other.height)} onChange={(next) => set({ height: next })} />
      <FigureSlot label="Allège" unit="m" param={sill} paramOf={same((other) => other.sill)} onChange={(next) => set({ sill: next })} />
      {(kind === 'window' || kind === 'glazed') && <PanelsSlot panels={panels} onChange={(next) => set({ panels: next })} />}
      {kind === 'door' && (
        <>
          <button type="button" className="draft-flip" aria-label="Changer la charnière de côté" title="Changer la charnière de côté" onClick={() => set({ leaf: { ...door, hinge: door.hinge === 'start' ? 'end' : 'start' } })}><Sign name="hinge" /></button>
          <button type="button" className="draft-flip" aria-label="Ouvrir de l'autre côté du mur" title="Ouvrir de l'autre côté du mur" onClick={() => set({ leaf: { ...door, side: door.side === 'left' ? 'right' : 'left' } })}><Sign name="side" /></button>
          <CheckSlot label="Double" isOn={door.double ?? false} onChange={(double) => set({ leaf: { ...door, double } })} />
        </>
      )}
    </>
  )
}

function PanelsSlot({ panels, onChange }: { panels: number | undefined; onChange(panels: number): void }) {
  const { ask } = useBench()
  return (
    <button
      type="button" className="draft-slot" aria-haspopup="dialog"
      onClick={(event) => ask({
        kind: 'value', label: 'Nombre de vantaux', unit: 'count', value: panels ?? null, from: event.currentTarget,
        give(next) {
          if (!Number.isInteger(next) || next < 1) return 'Il faut un nombre entier, à partir de 1.'
          onChange(next)
          return null
        },
      })}
    >
      <small>Vantaux</small><span>{panels ?? 'un seul'}</span>
    </button>
  )
}

type Plate = NonNullable<Choices['slab']>

/** A floor or a roof. The floor of a storey is on its level; for a roof, the architect says which one. */
function PlateChoices({ label, plate, level, onChange }: { label: string; plate: Plate | null; level: Id | null; onChange(plate: Plate): void }) {
  const [chosen, setChosen] = useState<Partial<Plate>>(plate ?? (level === null ? {} : { level }))
  function set(change: Partial<Plate>) {
    const { assembly, level } = { ...chosen, ...plate, ...change }
    setChosen({ ...chosen, ...change })
    if (assembly !== undefined && level !== undefined) onChange({ assembly, level })
  }
  const now = plate ?? chosen
  return (
    <>
      <AssemblySlot value={now.assembly ?? null} onChange={(assembly) => set({ assembly })} />
      <LevelSlot label={label} value={now.level ?? null} onChange={(next) => set({ level: next })} />
    </>
  )
}

const CORNERS = [{ value: 'steps', name: 'Tournant' }, { value: 'landing', name: 'Palier' }] as const

function StairChoices({ stair, level, choose }: { stair: Choices['stair']; level: Id; choose: Choose }) {
  // It can be drawn at once: all that is not given yet waits.
  useEffect(() => {
    if (!stair) choose({ stair: { width: UNKNOWN, risers: UNKNOWN, thickness: UNKNOWN, from: { level }, to: unknownFrom(level), corners: 'steps' } })
  })
  if (!stair) return null
  const set = (change: Partial<typeof stair>) => choose({ stair: { ...stair, ...change } })
  return (
    <>
      <HeightSlot label="Départ" height={stair.from} heightOf={heightsOf('stair', ({ from }) => from)} onChange={(from) => set({ from })} />
      <HeightSlot label="Arrivée" height={stair.to} heightOf={heightsOf('stair', ({ to }) => to)} onChange={(to) => set({ to })} />
      <FigureSlot label="Largeur" unit="m" param={stair.width} paramOf={of('stair', ({ width }) => width)} onChange={(width) => set({ width })} />
      <FigureSlot label="Contremarches" unit="count" param={stair.risers} paramOf={of('stair', ({ risers }) => risers)} onChange={(risers) => set({ risers })} />
      <FigureSlot label="Paillasse" unit="m" param={stair.thickness} paramOf={of('stair', ({ thickness }) => thickness)} onChange={(thickness) => set({ thickness })} />
      <ToggleSlot label="Dans les angles" options={CORNERS} value={stair.corners} onChange={(corners) => set({ corners })} />
    </>
  )
}

const STYLES = [{ value: 'bars', name: 'Barreaux' }, { value: 'glass', name: 'Verre' }, { value: 'solid', name: 'Plein' }] as const

function RailingChoices({ railing, choose }: { railing: Choices['railing']; choose: Choose }) {
  return (
    <>
      <ToggleSlot label="Style" options={STYLES} value={railing.style} onChange={(style) => choose({ railing: { ...railing, style } })} />
      <FigureSlot label="Hauteur" unit="m" param={railing.height} paramOf={of('railing', ({ height }) => height)} onChange={(height) => choose({ railing: { ...railing, height } })} />
    </>
  )
}
