import { fieldOf } from '../../core/put'
import type { Field, Param, Roof } from '../../core/types'
import { find } from '../../core/values'
import { given } from '../../edit/change'
import { written } from '../number'
import { isOffset } from '../panels/offsets'
import { NumberField } from '../parts/number-field'
import { counted, followers, isShared } from '../sharing'
import { changesOf, sharedBy, UNKNOWN, withAt } from './changes'
import { slopeText, toDegrees, toPercent, useSlopeUnit } from './slope-unit'
import { useRoof } from './work'

interface ValueFieldProps {
  label: string
  /** Where the value stands in the roof. Several places are given the same one together. */
  fields: readonly Field[]
  rule: 'size' | 'distance' | 'slope'
  /** What the pictures call it: they show what it measures while the field is in use. */
  name?: string
  /** What its absence means, such as « aucun », and how to come back to it. Zero does the same. */
  none?: { name: string; action: string }
  /** Says why the roof cannot be like that, before it is. */
  check?: (next: Roof) => string | null
}

/** A value of the roof. Emptied, it is unknown again. */
export function ValueField({ label, fields, rule, name = label, none, check }: ValueFieldProps) {
  const { project, roof, run, ask } = useRoof()
  const unit = useSlopeUnit()
  const params = fields.map((field) => fieldOf(roof, field) as Param | undefined)
  const shared = sharedBy(project, params)
  const [first] = params
  const global = first && isShared(first) && params.every((param) => param && isShared(param) && param.global === first.global) ? find(project.globals, first.global) : undefined
  const isPercent = rule === 'slope' && unit === 'percent'
  const own = shared.is === 'number' ? shared.value : null
  const value = own !== null && isPercent ? Math.round(toPercent(own) * 100) / 100 : own

  /** A shared value changes for all that follow it. */
  function give(to: Param | undefined, text: string): string | null {
    if (global) return run(`${global.name} : ${text}`, [{ do: 'set', in: 'globals', id: global.id, field: ['value'], to }])
    const next = fields.reduce((before, field) => withAt(before, field, to), roof)
    return check?.(next) ?? run(`${label} : ${text}`, changesOf(roof, next))
  }
  function type(typed: number): string | null {
    if (typed === 0 && none) return give(undefined, none.name)
    const number = isPercent ? toDegrees(typed) : typed
    return give(given(number), rule === 'slope' ? slopeText(number, unit) : `${written(number, 'm')} m`)
  }

  const others = global ? followers(project, 'globals', global.id).length : 0
  const note = [
    isPercent ? 'en %' : '',
    rule === 'slope' && own !== null ? `soit ${slopeText(own, isPercent ? 'deg' : 'percent')}` : '',
    global ? `${global.name}${others > 1 ? `, suivie par ${counted(others)}` : ''}` : '',
  ].filter(Boolean).join(', ')
  const other = !none ? null
    : shared.is === 'absent' ? <button type="button" className="link" onClick={() => void give(UNKNOWN, 'inconnu')}>Je ne sais pas</button>
      : shared.is === 'unknown' && <button type="button" className="link" onClick={() => void give(undefined, none.name)}>{none.action}</button>
  return (
    <div onFocus={() => ask(name)} onBlur={() => ask(null)}>
      <NumberField
        label={label} value={value} unit={isPercent ? 'count' : rule === 'slope' ? 'deg' : 'm'} isPlain={value === null} isSigned={fields.some(isOffset)} note={note || undefined} action={other || undefined}
        {...(shared.is === 'mixed' ? { empty: 'divers' } : shared.is === 'absent' && { empty: none?.name })}
        onChange={type} onClear={() => give(UNKNOWN, 'inconnu')}
      />
    </div>
  )
}
