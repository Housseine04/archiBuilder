import { capital, elementNames, fieldName, nounOf } from '../../core/french'
import { storeysOf } from '../../core/storeys'
import type { Element, Item, Opening, Room, Stair, Wall } from '../../core/types'
import { find } from '../../core/values'
import { isPerson } from '../../library'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { PeopleFields } from '../people/item-fields'
import { Sources } from '../sheets/sources'
import { titleOf } from '../titles'
import { common, setAll, type Some } from './common'
import { alike, ENDS, goesWith, heightAt, placesOf, removeAll, sharedValues, toStorey } from './element-commands'
import { EndFields } from './ends'
import { ItemFields } from './item'
import { MadeOf } from './made-of'
import { OpeningFields, OpeningFinish } from './opening'
import { usePanel } from './pages'
import { ParamField } from './param-field'
import { PillarFinish, RailingFields } from './railing'
import { RoofFields } from './roof'
import { RoomFields } from './room'
import { useRun } from './run'
import { StairFields } from './stair'
import { WallFinish, WallPlace } from './wall'

/** The names that say more than those of the core. */
const LABELS: Record<string, string> = { 'opening position': 'Depuis le début du mur', 'stair thickness': 'Épaisseur de la paillasse', 'stair risers': 'Contremarches', 'opening panels': 'Vantaux' }
/** The order in which one speaks of a window or of a stair. */
const ORDER = ['width', 'height', 'sill', 'risers', 'depth', 'thickness']
/** The values that have their own place in the panel. */
const ELSEWHERE = ['position', 'slopes']

/** Everything that can be changed of one element, or of several together: what they share, and what they do not. */
export function ElementPanel({ elements }: { elements: Some<Element> }) {
  const { stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const [element] = elements
  const isOne = elements.length === 1
  const only = <T extends Element>(type: T['type']) => (elements.every((one) => one.type === type) ? (elements as unknown as Some<T>) : null)
  const [walls, openings, rooms, items, stairs] = [only<Wall>('wall'), only<Opening>('opening'), only<Room>('room'), only<Item>('item'), only<Stair>('stair')]
  const [railings, pillars] = [only('railing'), only('pillar')]
  const ends = ENDS.filter((end) => elements.every((one) => heightAt(one, end)))
  const rank = (field: string | number | undefined) => ORDER.indexOf(String(field))
  const values = sharedValues(elements).filter(({ at }) => !ELSEWHERE.includes(String(at[0]))).sort((a, b) => rank(a.at[0]) - rank(b.at[0]))
  return (
    <>
      <p className="note is-quiet">{isOne
        ? [capital(nounOf(element).one), find(project.storeys, element.storey)?.name].filter(Boolean).join(' · ')
        : typeset(capital(elementNames(project, elements)))}</p>
      {isOne && stage.incomplete(element.id).map((text) => <p key={text} className="incomplete">{typeset(text)}</p>)}
      {openings && <OpeningFields openings={openings} />}
      {rooms && <RoomFields rooms={rooms} />}
      {items && (items.every(({ model }) => isPerson(model)) ? <PeopleFields items={items} /> : <ItemFields items={items} />)}
      {elements.every((one) => 'assembly' in one) && <MadeOf elements={elements as Parameters<typeof MadeOf>[0]['elements']} />}
      {railings && <RailingFields railings={railings as Parameters<typeof RailingFields>[0]['railings']} />}
      {values.length > 0 && <section>{values.map(({ at, rule }) => <ParamField key={at.join('.')} places={placesOf(elements)} field={at} rule={rule} label={(openings?.every(({ kind }) => kind === 'door') && at[0] === 'sill' ? 'Seuil' : LABELS[`${element.type} ${at[0]}`]) ?? capital(fieldName(at))} />)}</section>}
      {isOne && element.type === 'roof' && <RoofFields roof={element} />}
      {stairs && <StairFields stairs={stairs} />}
      {openings && <OpeningFinish openings={openings} />}
      {pillars && <PillarFinish pillars={pillars} />}
      {walls && <WallFinish walls={walls} />}
      {ends.map((end) => <EndFields key={end} elements={elements} end={end} isOnly={ends.length === 1} />)}
      {isOne && <Sources places={[{ in: 'elements', id: element.id }]} />}
      <Fold label="Autres réglages">
        {isOne && !rooms && <NameField element={element} />}
        {openings && <ParamField places={placesOf(openings)} field={['position']} rule="distance" label={LABELS['opening position']!} />}
        {walls && <WallPlace walls={walls} />}
        <StoreyField elements={elements} />
        <Others elements={elements} />
        <Remove elements={elements} />
      </Fold>
    </>
  )
}

function NameField({ element }: { element: Element }) {
  const run = useRun()
  return <TextField label={element.type === 'opening' ? 'Repère' : 'Nom'} value={element.name ?? ''} onChange={(text) => run(`Nom : ${text || 'aucun'}`, setAll('elements', [element], ['name'], text || null))} />
}

function StoreyField({ elements }: { elements: Some<Element> }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  if (elements.every(({ type }) => type === 'opening')) return null
  const storey = common(elements, (element) => element.storey)
  return (
    <>
      <SelectField
        label="Étage" value={storey?.value ?? null} isMixed={!storey} options={storeysOf(project).reverse().map(({ id, name }) => ({ value: id, name }))}
        onChange={(id) => { const to = find(project.storeys, id)!; tell(run(`Étage : ${to.name}`, toStorey(project, elements, to))) }}
      />
      {refusal}
    </>
  )
}

/** Goes on with the elements of the same kind, to change them together. */
function Others({ elements }: { elements: Some<Element> }) {
  const project = useDesk((state) => state.project)
  const { select } = usePanel()
  const [storey, all] = [alike(project, elements, 'storey'), alike(project, elements, 'all')]
  const { many, feminine } = nounOf(elements[0])
  const isSameKind = common(elements, (element) => nounOf(element).many) !== null
  if (!isSameKind) return null
  const every = feminine ? 'Toutes les' : 'Tous les'
  return (
    <>
      {storey.length > elements.length && <button type="button" className="link" onClick={() => select(storey)}>{every} {many} de l'étage ({storey.length})</button>}
      {all.length > storey.length && <button type="button" className="link" onClick={() => select(all)}>{every} {many} ({all.length})</button>}
    </>
  )
}

function Remove({ elements }: { elements: Some<Element> }) {
  const project = useDesk((state) => state.project)
  const { select } = usePanel()
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const openings = goesWith(project, elements)
  return (
    <>
      {refusal}
      <button
        type="button" className="link is-removing" onClick={() => {
          const reason = run(`Suppression : ${headingOf(elements)}`, removeAll(elements))
          tell(reason)
          if (!reason) select([])
        }}
      >Supprimer{openings && ` avec ${openings}`}</button>
    </>
  )
}

/** The title of one element, or "3 fenêtres". */
export function headingOf(elements: Some<Element>): string {
  const [element] = elements
  if (elements.length > 1) return `${elements.length} ${common(elements, (one) => nounOf(one).many)?.value ?? 'éléments'}`
  return titleOf(element)
}
