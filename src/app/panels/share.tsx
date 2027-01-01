import { useState } from 'react'
import { RULES } from '../../core/check'
import { fieldOf } from '../../core/put'
import type { Id, Param } from '../../core/types'
import { find, known, resolve } from '../../core/values'
import { useDesk } from '../context'
import { UNIT, written } from '../number'
import { NameDialog } from '../parts/name-dialog'
import { useRefusal } from '../parts/refusal'
import { counted, followers, isShared } from '../sharing'
import { common } from './common'
import { usePanel } from './pages'
import type { ParamFieldProps } from './param-field'
import { useRun } from './run'
import { giveTo, newId, share, valueOf } from './value-commands'

/** Whether a value stands alone, or follows one that others follow too. */
export function SharePage({ places, field, label, rule }: Pick<ParamFieldProps, 'places' | 'field' | 'label' | 'rule'>) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { back } = usePanel()
  const { tell, refusal } = useRefusal()
  const [isNaming, setIsNaming] = useState(false)
  const { unit, problem } = RULES[rule]
  const param = common(places, (place) => fieldOf(find<{ id: Id }>(project[place.in], place.id), field) as Param | undefined)?.value
  const value = param ? resolve(project, param) ?? null : null
  const own = param && !isShared(param) ? param : undefined
  const text = (one: number | undefined | null) => (one === undefined || one === null ? '?' : `${written(one, unit)}${UNIT[unit] && ` ${UNIT[unit]}`}`)
  const suited = Object.values(project.globals).filter((global) => global.unit === unit && (global.value.status === 'unknown' || !problem(global.value.value)))

  function give(to: Param, name: string) {
    const reason = run(`${label} : ${name}`, giveTo(places, field, to))
    tell(reason)
    if (!reason) back()
  }

  return (
    <>
      <p className="note">Une valeur partagée se change une seule fois, pour tout ce qui la suit.</p>
      <ul className="rows">
        <li>
          <button type="button" aria-pressed={own !== undefined} disabled={param === undefined} onClick={() => give(own ?? valueOf(value), 'valeur propre')}>
            Valeur propre{own && <span className="figure">{text(value)}</span>}
          </button>
        </li>
        {suited.map((global) => (
          <li key={global.id}>
            <button type="button" aria-pressed={param !== undefined && isShared(param) && param.global === global.id} onClick={() => give({ global: global.id }, global.name)}>
              <span>{global.name}<small>{counted(followers(project, 'globals', global.id).length)}</small></span><span className="figure">{text(known(global.value))}</span>
            </button>
          </li>
        ))}
      </ul>
      {refusal}
      {own && <button type="button" className="button is-wide" onClick={() => setIsNaming(true)}>Partager cette valeur</button>}
      {isNaming && (
        <NameDialog
          title="Partager cette valeur" label="Nom de la valeur partagée" name={label} action="Partager" onClose={() => setIsNaming(false)}
          onName={(name) => {
            const reason = run(`Valeur partagée ${name}`, share(newId(), name, unit, own!, places, field))
            if (!reason) back()
            return reason
          }}
        />
      )}
    </>
  )
}
