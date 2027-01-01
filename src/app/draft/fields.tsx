import { known, resolve } from '../../core/values'
import type { Element, Height, Id, Param, Value } from '../../core/types'
import { useDesk } from '../context'
import { levelText, UNIT, written, type Unit } from '../number'
import { given, isShared } from '../sharing'
import { useBench, type Missing } from './bench'
import { isUnknown, levelsOf, sharedFor, storeysOf, unknownFrom, UNKNOWN } from './choosing'

/** One choice of the bar: its name, small, over its value. */
export function Slot({ label, children, isOpen }: { label: string; children: React.ReactNode; isOpen?: boolean }) {
  return <label className={`draft-slot${isOpen ? ' is-open' : ''}`}><small>{label}</small>{children}</label>
}

interface FigureSlotProps {
  label: string
  unit: Unit
  param: Param
  onChange(param: Param): void
  /** Where similar elements keep the same value, to offer what they share. */
  paramOf?(element: Element): Param | undefined
}

/** A value that can be given now, shared with others, or left for later. */
export function FigureSlot({ label, unit, param, onChange, paramOf }: FigureSlotProps) {
  const { ask } = useBench()
  const project = useDesk((state) => state.project)
  const value = resolve(project, param)
  const ownUnit = UNIT[unit] && ` ${UNIT[unit]}`
  return (
    <button
      type="button" className={`draft-slot${value === undefined ? ' is-open' : ''}`} aria-haspopup="dialog"
      onClick={(event) => ask({
        kind: 'value', label, unit, value: value ?? null, from: event.currentTarget,
        ...(paramOf && { shared: sharedFor(project, label, unit, paramOf), follow: (id: Id) => onChange({ global: id }) }),
        ...(isShared(param) && { followed: param.global }),
        give(next) {
          onChange(given(next))
          return null
        },
        forget: () => onChange(UNKNOWN),
      })}
    >
      <small>{label}</small>
      <span>{value === undefined ? 'à préciser' : `${written(value, unit)}${ownUnit}`}</span>
    </button>
  )
}

/** The same for a value that no other can share. */
export const ValueSlot = ({ onChange, value, ...rest }: { label: string; unit: Unit; value: Value; onChange(value: Value): void }) =>
  <FigureSlot {...rest} param={value} onChange={(param) => { if ('status' in param) onChange(param) }} />

/** The composition of a wall, a floor or a roof. */
export function AssemblySlot({ value, onChange }: { value: Id | null; onChange(id: Id): void }) {
  const assemblies = useDesk((state) => state.project.assemblies)
  const isKnown = value !== null && Object.hasOwn(assemblies, value)
  return (
    <Slot label="Composition" isOpen={!isKnown}>
      <select value={isKnown ? value : ''} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>à choisir</option>
        {Object.values(assemblies).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </Slot>
  )
}

const LATER = '?'

function LevelOptions() {
  const project = useDesk((state) => state.project)
  return levelsOf(project).map(({ id, name, elevation }) => {
    const height = known(elevation)
    return <option key={id} value={id}>{name}{height === undefined ? '' : ` (${levelText(height)})`}</option>
  })
}

/** A level that has to be chosen. */
export function LevelSlot({ label, value, onChange }: { label: string; value: Id | null; onChange(level: Id): void }) {
  return (
    <Slot label={label} isOpen={value === null}>
      <select value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>à choisir</option>
        <LevelOptions />
      </select>
    </Slot>
  )
}

interface HeightSlotProps {
  label: string
  height: Height
  onChange(height: Height): void
  /** The same height of similar elements, to offer the distance that they share. */
  heightOf(element: Element): Height | undefined
}

/** A level that can wait, and the distance from it when there is one. */
export function HeightSlot({ label, height, onChange, heightOf }: HeightSlotProps) {
  const isOpen = isUnknown(height)
  return (
    <>
      <Slot label={label} isOpen={isOpen}>
        <select value={isOpen ? LATER : height.level} onChange={(event) => onChange(event.target.value === LATER ? unknownFrom(height.level) : { level: event.target.value })}>
          <option value={LATER}>à préciser</option>
          <LevelOptions />
        </select>
      </Slot>
      {!isOpen && <OffsetSlot label={label} height={height} onChange={onChange} heightOf={heightOf} />}
    </>
  )
}

function OffsetSlot({ height, onChange, heightOf }: HeightSlotProps) {
  const { ask } = useBench()
  const project = useDesk((state) => state.project)
  const { level, offset } = height
  const value = offset === undefined ? 0 : resolve(project, offset)
  return (
    <button
      type="button" className="draft-slot is-offset" aria-haspopup="dialog"
      onClick={(event) => ask({
        kind: 'value', label: 'Décalage du niveau', unit: 'm', isSigned: true, value: value ?? null, from: event.currentTarget,
        shared: sharedFor(project, 'dessous', 'm', (element) => {
          const other = heightOf(element)
          return other?.level === level ? other.offset : undefined
        }),
        follow: (id) => onChange({ level, offset: { global: id } }),
        ...(offset && isShared(offset) && { followed: offset.global }),
        give(next) {
          onChange(next === 0 ? { level } : { level, offset: given(next) })
          return null
        },
      })}
    >
      <small>Décalage</small>
      <span>{offset === undefined ? 'aucun' : value === undefined ? 'à préciser' : `${levelText(value)} m`}</span>
    </button>
  )
}

interface ToggleSlotProps<T extends string> {
  label: string
  options: ReadonlyArray<{ value: T; name: string; sign?: React.ReactNode }>
  value: T
  onChange(value: T): void
}

/** A few options side by side. With a sign, their name is only read aloud. */
export function ToggleSlot<T extends string>({ label, options, value, onChange }: ToggleSlotProps<T>) {
  return (
    <div className="draft-toggle" role="group" aria-label={label}>
      {options.map((one) => (
        <button key={one.value} type="button" aria-pressed={one.value === value} aria-label={one.name} title={one.name} onClick={() => onChange(one.value)}>{one.sign ?? one.name}</button>
      ))}
    </div>
  )
}

export function CheckSlot({ label, isOn, onChange }: { label: string; isOn: boolean; onChange(isOn: boolean): void }) {
  return <button type="button" className="draft-check" role="switch" aria-checked={isOn} onClick={() => onChange(!isOn)}><i aria-hidden="true" />{label}</button>
}

const NEEDS: Record<Missing, { text: string; button: string }> = {
  assemblies: { text: 'Aucune composition n’existe encore dans ce projet.', button: 'Créer une composition' },
  levels: { text: 'Aucun niveau n’existe encore dans ce projet.', button: 'Créer les niveaux' },
  storeys: { text: 'Aucun étage n’existe encore dans ce projet.', button: 'Créer les étages' },
}

/** Says what a tool cannot do without, and leads there. */
export function Need({ what }: { what: Missing }) {
  const { onMissing } = useBench()
  const { text, button } = NEEDS[what]
  return <p className="draft-need">{text}<button type="button" className="button" onClick={() => onMissing(what)}>{button}</button></p>
}

/** The first thing that is missing in the project for a tool, or null. */
export function useMissing(needs: readonly Missing[]): Missing | null {
  const project = useDesk((state) => state.project)
  return needs.find((what) => (what === 'storeys' ? storeysOf(project) : Object.keys(project[what])).length === 0) ?? null
}
