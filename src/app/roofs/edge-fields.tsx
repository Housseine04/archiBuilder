import { find } from '../../core/values'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { changesOf, UNKNOWN, withAt } from './changes'
import { EavesPicture } from './eaves-picture'
import { FinishField } from './finish-field'
import { ValueField } from './value-field'
import { useRoof } from './work'

const CUTS = [{ value: 'plumb', name: "D'aplomb" }, { value: 'square', name: "D'équerre" }] as const

/** The flat part on top, how the low edge is cut, and what covers the edge. */
export function EdgeFields() {
  const { project, roof, change } = useRoof()
  const { tell, refusal } = useRefusal()
  const isSloped = Object.keys(roof.slopes).length > 0
  const cut = roof.eaves ?? 'plumb'
  return (
    <>
      {isSloped && (
        <>
          <Switch label="Sommet plat" isOn={roof.flatAbove !== undefined} onChange={(isOn) => tell(change(isOn ? 'Sommet plat' : 'Sans sommet plat', withAt(roof, ['flatAbove'], isOn ? UNKNOWN : undefined)))} />
          {roof.flatAbove && <ValueField label="Au-dessus de l'égout" fields={[['flatAbove']]} rule="size" />}
          <h4>Coupe de l'égout</h4>
          <div className="roof-cuts" role="group" aria-label="Coupe de l'égout">
            {CUTS.map(({ value, name }) => (
              <button key={value} type="button" aria-pressed={value === cut} onClick={() => { if (value !== cut) tell(change(`Égout coupé ${name.toLowerCase()}`, withAt(roof, ['eaves'], value))) }}>
                <EavesPicture project={project} roof={roof} cut={value} /><span>{name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <FinishField label="Finition de la tranche" none="Couches apparentes" id={roof.edge} onChange={(id, name) => change(`Tranche du toit : ${name}`, withAt(roof, ['edge'], id))} />
      {refusal}
    </>
  )
}

/** What it says while it is closed. */
export function EdgeSummary() {
  const { project, roof } = useRoof()
  return (roof.edge !== undefined && find(project.finishes, roof.edge)?.name) || 'Couches apparentes'
}
