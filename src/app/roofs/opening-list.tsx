import { useEffect, useRef } from 'react'
import { measure } from '../../core/french'
import type { Field, Roof, RoofOpening } from '../../core/types'
import { resolve } from '../../core/values'
import { newProblem } from '../../edit/roof-openings'
import { sidesOf } from '../../edit/roofs'
import { typeset } from '../number'
import { newId } from '../panels/value-commands'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { troubles } from './built'
import { withAt, withOpenings } from './changes'
import { DormerFields } from './dormer-fields'
import { FinishField } from './finish-field'
import { PLACES, SlopePicture } from './opening-pictures'
import { KINDS, newOpening, titleOf } from './openings'
import { ValueField } from './value-field'
import { useRoof } from './work'

/** The roof windows and the dormers. One is open at a time, with its values. */
export function OpeningList() {
  const { project, roof, part, choose, change } = useRoof()
  const { tell, refusal } = useRefusal()
  const openings = roof.openings ?? []
  const reasons = troubles(project, roof)
  const sloped = sidesOf(roof).filter(({ index, isCurved }) => roof.slopes[index] && !isCurved)
  const host = sloped.find(({ index }) => index === part) ?? sloped[0]

  function add(kind: RoofOpening['kind']) {
    const own = newOpening(project, kind, newId(), host!.index)
    const reason = change(`Nouvelle ${KINDS[kind].toLowerCase()}`, withOpenings(roof, [...openings, own]))
    tell(reason)
    if (!reason) choose(own.id)
  }
  return (
    <>
      <ul className="roof-openings">
        {openings.map((own, i) => <Row key={own.id} own={own} index={i} problem={reasons.get(own.id)} />)}
      </ul>
      {refusal}
      {host
        ? (
          <div className="button-pair">
            {(['window', 'dormer'] as const).map((kind) => <button key={kind} type="button" className="button roof-add" onClick={() => add(kind)}><Icon name="plus" />{KINDS[kind]}</button>)}
          </div>
        )
        : openings.length === 0 && <p className="note is-quiet">Il faut un versant droit pour y placer une fenêtre de toit ou une lucarne.</p>}
    </>
  )
}

function Row({ own, index, problem }: { own: RoofOpening; index: number; problem: string | undefined }) {
  const { project, roof, part, choose } = useRoof()
  const row = useRef<HTMLLIElement>(null)
  const isOpen = own.id === part
  // Chosen on the plan, it may be out of sight.
  useEffect(() => { if (isOpen) row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [isOpen])
  const sizes = [own.width, own.kind === 'window' ? own.length : own.height].map((param) => resolve(project, param))
  return (
    <li ref={row} className={isOpen ? 'is-open' : undefined}>
      <button type="button" className="roof-opening" aria-expanded={isOpen} onClick={() => choose(isOpen ? null : own.id)}>
        <span>{titleOf(roof, own)}<small>Côté {own.side + 1}{problem && ', à corriger'}</small></span>
        <span className="figure">{sizes.map((size) => (size === undefined ? '?' : measure(size, 'm').replace(' m', ''))).join(' × ')}<Icon name={isOpen ? 'up' : 'down'} /></span>
      </button>
      {problem && <p className="incomplete">{typeset(problem)}</p>}
      {isOpen && <OpeningFields own={own} index={index} />}
    </li>
  )
}

function OpeningFields({ own, index }: { own: RoofOpening; index: number }) {
  const { project, roof, change, choose } = useRoof()
  const { tell, refusal } = useRefusal()
  const title = titleOf(roof, own)
  const at = (...field: Field): Field => ['openings', index, ...field]
  const check = (next: Roof) => newProblem(project, roof, next)
  const keep = (label: string, next: Roof) => check(next) ?? change(label, next)
  const sloped = sidesOf(roof).filter(({ index: side, isCurved }) => (roof.slopes[side] && !isCurved) || side === own.side)
  const value = (name: keyof typeof PLACES, rule: 'size' | 'distance') => <ValueField label={PLACES[name]} fields={[at(name)]} rule={rule} check={check} />
  return (
    <div className="roof-opening-fields">
      <SlopePicture opening={own} />
      <SelectField
        label="Versant" value={String(own.side)} options={sloped.map(({ index: side }) => ({ value: String(side), name: `Côté ${side + 1}` }))}
        onChange={(side) => tell(keep(`${title} : côté ${Number(side) + 1}`, withAt(roof, at('side'), Number(side))))}
      />
      {refusal}
      {value('position', 'distance')}
      {value('up', 'distance')}
      {value('width', 'size')}
      {own.kind === 'window' ? value('length', 'size') : <DormerFields own={own} at={at} check={check} />}
      <TextField label="Nom" value={own.name ?? ''} onChange={(name) => change(`Nom : ${name || 'aucun'}`, withAt(roof, at('name'), name || undefined))} />
      <FinishField label={own.kind === 'window' ? 'Finition du cadre' : 'Finition des murs'} none="Sans finition" id={own.finish} onChange={(id, name) => change(`${title} : ${name}`, withAt(roof, at('finish'), id))} />
      <button
        type="button" className="link is-removing" onClick={() => {
          const reason = change(`Suppression : ${title}`, withOpenings(roof, roof.openings!.filter(({ id }) => id !== own.id)))
          tell(reason)
          if (!reason) choose(null)
        }}
      >Supprimer {own.kind === 'window' ? 'la fenêtre de toit' : 'la lucarne'}</button>
    </div>
  )
}

export type Checked = (next: Roof) => string | null
export type At = (...field: Field) => Field
