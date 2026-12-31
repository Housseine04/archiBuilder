import { capital, fieldName, nounOf, quoted } from '../../core/french'
import { RULES } from '../../core/check'
import { contentsOf } from '../../core/shape'
import type { Command, Element, Height, Item } from '../../core/types'
import { find, heightOf } from '../../core/values'
import { modelOf } from '../../library'
import { useDesk, useWorkshop } from '../context'
import { levelText, typeset } from '../number'
import { NumberField } from '../parts/number-field'
import { LevelField, ParamField } from '../parts/param-field'
import { useRefusal } from '../parts/refusal'
import { followers, given } from '../sharing'
import { FinishPicker } from './finish'
import { Composition } from './values'

const ENDS = { base: 'Bas', top: 'Haut', from: 'Départ', to: 'Arrivée' } as const
type End = keyof typeof ENDS

/** The values of one element, with those that it shares with others. */
export function ElementPanel({ element }: { element: Element }) {
  const { stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const ends = (['to', 'from', 'top', 'base'] as const).flatMap((end): Array<[End, Height]> => {
    const height = (element as unknown as Partial<Record<End, Height>>)[end]
    return height ? [[end, height]] : []
  })
  const values = contentsOf('elements', element).values.filter(({ at }) => at.at(-1) !== 'offset')
  const assembly = 'assembly' in element ? find(project.assemblies, element.assembly) : undefined
  const incomplete = stage.incomplete(element.id)
  return (
    <>
      <p className="note is-quiet">{[capital(nounOf(element).one), find(project.storeys, element.storey)?.name].filter(Boolean).join(' · ')}</p>
      {incomplete.map((text) => <p key={text} className="incomplete">{typeset(text)}</p>)}
      {values.length > 0 && (
        <section>
          {values.map(({ at, param, rule }) => (
            <ParamField key={at.join('.')} element={element} field={at} param={param} unit={RULES[rule].unit} label={at[0] === 'slopes' ? `Pente du côté ${Number(at[1]) + 1}` : capital(fieldName(at))} />
          ))}
        </section>
      )}
      {ends.map(([end, height]) => <EndValues key={end} element={element} end={end} height={height} isOnly={ends.length === 1} />)}
      {element.type === 'wall' && element.external && <FinishPicker wall={element} />}
      {assembly && (
        <section>
          <h3>Composition</h3>
          <Composition key={assembly.id} assembly={assembly} isOpen />
          <OwnComposition element={element} />
        </section>
      )}
      {element.type === 'item' && <ItemValues item={element} />}
    </>
  )
}

/** A height: its level, which others share, and its own distance from it. */
function EndValues({ element, end, height, isOnly }: { element: Element; end: End; height: Height; isOnly: boolean }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { tell, refusal } = useRefusal()
  const level = find(project.levels, height.level)
  const absolute = heightOf(project, height)
  const name = isOnly ? 'Dessus' : ENDS[end]
  return (
    <section>
      <h3>{name}<span className="figure">{absolute === undefined ? '?' : levelText(absolute)}</span></h3>
      <LevelField
        id={height.level} label={`Niveau ${level?.name ?? ''}`}
        action={!height.offset && <button type="button" className="link" onClick={() => tell(desk.run(`${name} : décalage propre`, [{ do: 'set', in: 'elements', id: element.id, field: [end, 'offset'], to: given(0) }]))}>Décaler du niveau</button>}
      />
      {height.offset && <ParamField element={element} field={[end, 'offset']} param={height.offset} label="Décalage" unit="m" />}
      {refusal}
    </section>
  )
}

/** A wall or a floor can leave the composition that it shares. */
function OwnComposition({ element }: { element: Element }) {
  const { desk } = useWorkshop()
  const { tell, refusal } = useRefusal()
  const project = useDesk((state) => state.project)
  if (!('assembly' in element) || followers(project, 'assemblies', element.assembly).length < 2) return null
  const shared = find(project.assemblies, element.assembly)
  if (!shared) return null
  function leave() {
    let id = `${element.id}-own`
    while (Object.hasOwn(project.assemblies, id)) id += '-2'
    const commands: Command[] = [
      { do: 'add', to: 'assemblies', entry: { ...shared!, id, name: `${shared!.name}, ${quoted(element.name ?? nounOf(element).one)}` } },
      { do: 'set', in: 'elements', id: element.id, field: ['assembly'], to: id },
    ]
    tell(desk.run('Composition propre', commands))
  }
  return <>{refusal}<button type="button" className="link" onClick={leave}>Donner sa propre composition</button></>
}

function ItemValues({ item }: { item: Item }) {
  const { desk } = useWorkshop()
  const { tell, refusal } = useRefusal()
  const model = modelOf(item.model)
  const set = (field: string, to: unknown, label: string) => desk.run(label, [{ do: 'set', in: 'elements', id: item.id, field: [field], to }])
  const variant = item.variant ?? model?.variants[0]?.id
  return (
    <section>
      <NumberField label="Rotation" value={item.rotation} unit="deg" onChange={(value) => set('rotation', value, 'Rotation')} />
      {model && model.variants.length > 1 && (
        <>
          <h3>Forme</h3>
          <ul className="rows">
            {model.variants.map(({ id, name }) => <li key={id}><button type="button" aria-pressed={id === variant} onClick={() => tell(set('variant', id, `Forme : ${name}`))}>{name}</button></li>)}
          </ul>
          {refusal}
        </>
      )}
    </section>
  )
}

/** "Façade sud", or "Canapé" for an object of the library. */
export const titleOf = (element: Element): string =>
  (element.type === 'item' ? modelOf(element.model)?.name : undefined) ?? element.name ?? capital(nounOf(element).one)
