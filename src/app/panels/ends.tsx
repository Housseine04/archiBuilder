import type { Element, Id, Value } from '../../core/types'
import { find, heightOf, known } from '../../core/values'
import { useDesk } from '../context'
import { levelText } from '../number'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { given } from '../sharing'
import { common, setAll, type Some } from './common'
import { heightAt, placesOf, type End } from './element-commands'
import { ParamField } from './param-field'
import { useRun } from './run'
import { upToRoof } from './to-roof'

const NAMES: Record<End, string> = { base: 'Bas', top: 'Haut', from: 'Départ', to: 'Arrivée' }

/** A height: the level that it follows, and its own distance from it. */
export function EndFields({ elements, end, isOnly }: { elements: Some<Element>; end: End; isOnly: boolean }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const level = common(elements, (element) => heightAt(element, end)!.level)
  const absolute = common(elements, (element) => heightOf(project, heightAt(element, end)!) ?? null)
  const onLevel = elements.filter((element) => heightAt(element, end)!.offset === undefined)
  // A floor or a footing has a single height, that of its top. A railing stands on its own.
  const name = isOnly && end === 'top' ? 'Dessus' : NAMES[end]
  const heights = (id: Id) => known(find(project.levels, id)!.elevation)
  const levels = Object.values(project.levels).sort((a, b) => (heights(b.id) ?? Infinity) - (heights(a.id) ?? Infinity))
  const toRoof = end === 'top' ? upToRoof(project, elements) : []
  const setOffset = (some: readonly Element[], to: Value | null, label: string) => tell(run(`${name} : ${label}`, setAll('elements', some, [end, 'offset'], to)))
  return (
    <section>
      <h3>{name}<span className="figure">{absolute ? (absolute.value === null ? '?' : levelText(absolute.value)) : 'divers'}</span></h3>
      <SelectField
        label="Niveau" value={level?.value ?? null} isMixed={!level}
        options={levels.map(({ id, name }) => ({ value: id, name: `${name} (${heights(id) === undefined ? '?' : levelText(heights(id)!)})` }))}
        onChange={(id) => tell(run(`${name} : ${find(project.levels, id)!.name}`, setAll('elements', elements, [end, 'level'], id)))}
      />
      {onLevel.length === 0
        ? (
          <>
            <ParamField places={placesOf(elements)} field={[end, 'offset']} label="Décalage" rule="distance" />
            <button type="button" className="link" onClick={() => setOffset(elements, null, 'sans décalage')}>Revenir au niveau</button>
          </>
        )
        : <button type="button" className="link" onClick={() => setOffset(onLevel, given(0), 'décalage propre')}>Décaler du niveau</button>}
      {toRoof.length > 0 && <button type="button" className="link" onClick={() => tell(run("Monter jusqu'au toit", toRoof))}>Monter jusqu'au toit</button>}
      {refusal}
    </section>
  )
}
