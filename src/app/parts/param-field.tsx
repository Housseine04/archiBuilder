import { metres } from '../../core/french'
import type { Element, Field, Id, Param } from '../../core/types'
import { find, known, resolve } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { UNIT, written, type Unit } from '../number'
import { counted, followers, given, isShared, sharedBy, usualGlobal } from '../sharing'
import { NumberField } from './number-field'
import { useRefusal } from './refusal'

interface SharedProps {
  id: Id
  /** What it is for one element, in the panel of this element. */
  label?: string
  action?: React.ReactNode
}

/** A value shared by the whole project. */
export function GlobalField({ id, label, action }: SharedProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const global = find(project.globals, id)
  if (!global) return null
  const { name, unit } = global
  const count = followers(project, 'globals', id).length
  return (
    <NumberField
      label={label ?? name} value={known(global.value) ?? null} unit={unit} note={label ? sharedBy(count) : counted(count)} action={action}
      onChange={(value) => desk.run(`${name} : ${written(value, unit)}`, [{ do: 'set', in: 'globals', id, field: ['value'], to: given(value) }])}
    />
  )
}

export function LevelField({ id, label, action }: SharedProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const level = find(project.levels, id)
  if (!level) return null
  const count = followers(project, 'levels', id).length
  return (
    <NumberField
      label={label ?? level.name} value={known(level.elevation) ?? null} unit="m" note={label ? sharedBy(count, true) : counted(count)} action={action}
      onChange={(value) => desk.run(`Niveau ${level.name} : ${metres(value)}`, [{ do: 'set', in: 'levels', id, field: ['elevation'], to: given(value) }])}
    />
  )
}

/** One value of an element: its own, or a shared one that it can leave and take again. */
export function ParamField({ element, field, param, label, unit }: { element: Element; field: Field; param: Param; label: string; unit: Unit }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { tell, refusal } = useRefusal()
  const value = resolve(project, param) ?? null
  const give = (to: unknown, name: string) => desk.run(name, [{ do: 'set', in: 'elements', id: element.id, field, to }])
  if (isShared(param)) {
    const leave = value !== null && <button type="button" className="link" onClick={() => tell(give(given(value), `${label} : valeur propre`))}>Donner sa propre valeur</button>
    return <><GlobalField id={param.global} label={label} action={leave || undefined} />{refusal}</>
  }
  const usual = usualGlobal(project, element, field)
  const shared = usual && known(usual.value)
  const follow = usual && (
    <button type="button" className="link" onClick={() => tell(give({ global: usual.id }, `${label} : valeur partagée`))}>
      Reprendre la valeur partagée{shared === undefined || shared === null ? '' : `, ${written(shared, usual.unit)}${UNIT[usual.unit] && ` ${UNIT[usual.unit]}`}`}
    </button>
  )
  return <><NumberField label={label} value={value} unit={unit} action={follow || undefined} onChange={(next) => give(given(next), `${label} : ${written(next, unit)}`)} />{refusal}</>
}
