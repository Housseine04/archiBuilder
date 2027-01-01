import { RULES, type Rule } from '../../core/check'
import { metres } from '../../core/french'
import { fieldOf } from '../../core/put'
import type { Field, Id, Param } from '../../core/types'
import { find, known, resolve } from '../../core/values'
import { useDesk } from '../context'
import { DOUBT, UNIT, written } from '../number'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { counted, followers, given, isShared, sharedBy, usualGlobal } from '../sharing'
import { common, type Some } from './common'
import { wrongSide } from './offsets'
import { usePanel } from './pages'
import { useRun } from './run'
import { SharePage } from './share'
import { giveTo, type Place } from './value-commands'

interface SharedProps {
  id: Id
  /** What it is for one element, in the panel of this element. */
  label?: string
  action?: React.ReactNode
  onOpen?: (() => void) | undefined
  /** Without buttons. A value that is not known never has any: there is nothing to start from. */
  isPlain?: boolean
  /** Says nothing of what follows it, where that is written in full. */
  isQuiet?: boolean
}

/** A value shared by the whole project. */
export function GlobalField({ id, label, isQuiet, isPlain, ...rest }: SharedProps) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const global = find(project.globals, id)
  if (!global) return null
  const { name, unit } = global
  const value = known(global.value) ?? null
  const count = followers(project, 'globals', id).length
  return (
    <NumberField
<<<<<<< ours
      {...rest} label={label ?? name} value={value} isPlain={isPlain || value === null} unit={unit} doubtful={DOUBT.size} note={isQuiet ? undefined : label ? sharedBy(count) : counted(count)}
      onChange={(next) => run(`${name} : ${written(next, unit)}`, [{ do: 'set', in: 'globals', id, field: ['value'], to: given(next) }])}
=======
      {...rest} label={label ?? name} value={value} isPlain={isPlain || value === null} unit={unit} note={isQuiet ? undefined : label ? sharedBy(count) : counted(count)}
      onChange={(next) => wrongSide(id, next) ?? run(`${name} : ${written(next, unit)}`, [{ do: 'set', in: 'globals', id, field: ['value'], to: given(next) }])}
>>>>>>> theirs
    />
  )
}

export function LevelField({ id, label, isQuiet, isPlain, ...rest }: SharedProps) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const level = find(project.levels, id)
  if (!level) return null
  const value = known(level.elevation) ?? null
  return (
    <NumberField
      {...rest} label={label ?? level.name} value={value} isPlain={isPlain || value === null} unit="m" doubtful={DOUBT.level} note={isQuiet ? undefined : counted(followers(project, 'levels', id).length)}
      onChange={(next) => run(`Niveau ${level.name} : ${metres(next)}`, [{ do: 'set', in: 'levels', id, field: ['elevation'], to: given(next) }])}
    />
  )
}

export interface ParamFieldProps {
  /** Where the value stands. Several are changed together. */
  places: Some<Place>
  field: Field
  label: string
  rule: Rule
  isPlain?: boolean
  /** Opens something else than the choice of a shared value. */
  onOpen?: () => void
}

/** A distance along a wall can be as long as the wall. */
const rangeOf = (field: Field) => (field.includes('position') ? undefined : field.includes('thickness') ? DOUBT.thickness : DOUBT.size)

/** One value: its own, or a shared one that it can leave and take again. */
export function ParamField({ places, field, label, rule, isPlain, onOpen }: ParamFieldProps) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { open } = usePanel()
  const { tell, refusal } = useRefusal()
  const { unit } = RULES[rule]
  const param = common(places, (place) => fieldOf(find<{ id: Id }>(project[place.in], place.id), field) as Param)?.value
  const value = param ? resolve(project, param) ?? null : null
  const give = (to: Param, name: string) => run(name, giveTo(places, field, to))
  const openPage = onOpen ?? (() => open({ title: () => label, view: <SharePage places={places} field={field} label={label} rule={rule} /> }))

  if (param && isShared(param)) {
    const leave = value !== null && !isPlain && <button type="button" className="link" onClick={() => tell(give(given(value), `${label} : valeur propre`))}>Donner sa propre valeur</button>
    return <><GlobalField id={param.global} label={label} action={leave || undefined} onOpen={openPage} {...(isPlain && { isPlain })} />{refusal}</>
  }
  const [first] = places
  const element = places.length === 1 && first.in === 'elements' && !isPlain ? find(project.elements, first.id) : undefined
  const usual = element && usualGlobal(project, element, field)
  const shared = usual && known(usual.value)
  const follow = usual && (
    <button type="button" className="link" onClick={() => tell(give({ global: usual.id }, `${label} : valeur partagée`))}>
      Reprendre la valeur partagée{shared === undefined || shared === null ? '' : `, ${written(shared, usual.unit)}${UNIT[usual.unit] && ` ${UNIT[usual.unit]}`}`}
    </button>
  )
  return (
    <>
      <NumberField
        label={label} value={value} unit={unit} action={follow || undefined} onOpen={openPage}
        isPlain={isPlain || value === null} {...(!param && { empty: 'divers' })} doubtful={rangeOf(field)}
        onChange={(next) => give(given(next), `${label} : ${written(next, unit)}`)}
      />
      {refusal}
    </>
  )
}
