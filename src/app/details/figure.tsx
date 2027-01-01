import { RULES, type Rule } from '../../core/check'
import type { Field, Param } from '../../core/types'
import { resolve } from '../../core/values'
import { setAll } from '../panels/common'
import { isOffset } from '../panels/offsets'
import { given, sharedBy, followers, isShared } from '../sharing'
import { UNIT, written } from '../number'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { paramAt, type Detail } from './detail'

interface FigureProps {
  detail: Detail
  field: Field
  label: string
  rule: Rule
  /** One that is not there is 0, and 0 takes it away. */
  isOptional?: boolean
  note?: string
  /** Without buttons, where something else stands beside it. */
  isPlain?: boolean
  /** How the figure is read when it is not kept in the same way. It is its own inverse. */
  turned?: (value: number) => number
}

/** One value of a detail. An emptied field makes it unknown again. */
export function Figure({ detail: { project, run, elements, onOpen }, field, label, rule, isOptional = false, note, isPlain = false, turned = (value) => value }: FigureProps) {
  const { tell, refusal } = useRefusal()
  const { unit } = RULES[rule]
  const found = paramAt(elements, field)
  const param = found?.value
  const value = param ? resolve(project, param) : undefined
  const shown = value !== undefined ? turned(value) : isOptional && found && !param ? 0 : null
  const give = (to: Param | null, name: string) => run(name, setAll('elements', elements, field, to))
  const named = (next: number) => `${label} : ${written(next, unit)}${UNIT[unit] && ` ${UNIT[unit]}`}`
  const open = onOpen && param && (() => onOpen({ places: elements.map(({ id }) => ({ in: 'elements' as const, id })) as never, field, label, rule }))

  if (param && isShared(param)) {
    const { global } = param
    const leave = value !== undefined && (
      <button type="button" className="link" onClick={() => tell(give(given(value), `${label} : valeur propre`))}>Donner sa propre valeur</button>
    )
    return (
      <>
        <NumberField
          label={label} value={shown} unit={unit} onOpen={open} isPlain={isPlain || shown === null} isSigned={isOffset(field)} action={leave || undefined}
          note={[note, sharedBy(followers(project, 'globals', global).length)].filter(Boolean).join(' · ')}
          onChange={(next) => run(named(next), [{ do: 'set', in: 'globals', id: global, field: ['value'], to: given(turned(next)) }])}
        />
        {refusal}
      </>
    )
  }
  return (
    <NumberField
      label={label} value={shown} unit={unit} note={note} onOpen={open} isPlain={isPlain || shown === null} isSigned={isOffset(field)} {...(!found && { empty: 'divers' })}
      onChange={(next) => (isOptional && next === 0 ? give(null, `${label} : aucun`) : give(given(turned(next)), named(next)))}
      onClear={() => give({ status: 'unknown' }, `${label} : à préciser`)}
    />
  )
}
