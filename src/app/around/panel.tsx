import { useMemo, useState } from 'react'
import { beneath } from '../../around/building'
import { changed } from '../../around/changes'
import { giveHeight, giveZero, hide, removeSurroundings } from '../../around/commands'
import { heightsOf } from '../../around/model/ground'
import { openHeights } from '../../around/heights'
import type { Extract } from '../../around/types'
import type { Command, Surroundings } from '../../core/types'
import { known } from '../../core/values'
import type { Polygon } from '../../plan/polygon'
import { useStage, useWorkshop } from '../context'
import { typeset } from '../number'
import { Fold } from '../parts/fold'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { useStore } from '../store'
import { Legend } from './legend'
import { useAround } from './own'
import { PlaceDialog } from './place'
import { middleAt, standing } from './placing'
import { SitePlan } from './site'
import './around.css'

type Run = (label: string, commands: Command[]) => string | null

/** Everything about the surroundings of a project: their place, what they still need, their sources, and their end. */
export function AroundPanel() {
  const bench = useAround()
  const { stage } = useWorkshop()
  const isShown = useStage(({ display }) => display.surroundings)
  const { settings } = useStore(bench.desk.state, ({ project }) => project)
  const { extract, footprint, model, isWorking, trouble, note } = useStore(bench.state, (state) => state)
  const [isPlacing, setIsPlacing] = useState(false)
  const [isOnSite, setIsOnSite] = useState(false)
  const { tell, refusal } = useRefusal()
  const { around } = settings
  const north = known(settings.north)
  const run: Run = (label, commands) => {
    const reason = bench.desk.run(label, commands)
    tell(reason)
    return reason
  }
  const dialog = isPlacing && <PlaceDialog bench={bench} onClose={() => setIsPlacing(false)} />

  if (!around) {
    return (
      <>
        <p className="note">{typeset('Le vrai quartier autour du bâtiment : voisins, rues, arbres, eau et relief, dans un rayon de 300\u00a0m.')}</p>
        <button type="button" className="button is-main" onClick={() => setIsPlacing(true)}>Choisir le lieu</button>
        {dialog}
      </>
    )
  }

  return (
    <>
      <Switch label="Afficher les alentours" isOn={isShown} onChange={(surroundings) => stage.show({ surroundings })} />
      {trouble && (
        <div role="alert">
          <p className="refusal">{typeset(trouble)}</p>
          <button type="button" className="button" onClick={bench.retry}>Réessayer</button>
        </div>
      )}
      {isWorking && <p className="note is-quiet" role="status">Calcul des alentours…</p>}
      {note && (
        <div className="around-ask" role="status">
          <p>{typeset(note)}</p>
          <div><button type="button" className="button" onClick={bench.acknowledge}>Compris</button></div>
        </div>
      )}
      {refusal}
      {extract && (
        <>
          <Under extract={extract} around={around} north={north} footprint={footprint} run={run} />
          {north === undefined && <p className="incomplete">{typeset('La direction du nord manque : sans elle, les alentours ne se placent pas. Tournez le bâtiment sur le plan du site.')}</p>}
          <button type="button" className="button around-wide" onClick={() => setIsOnSite(true)}>Placer le bâtiment sur le plan du site</button>
          <Zero extract={extract} around={around} north={north} footprint={footprint} run={run} />
          <Heights extract={extract} around={around} run={run} />
          {model && changed(extract, around).neighbours.length > 0 && <Legend extract={extract} around={around} />}
          <Fold label="Sources" summary={`Cartes du ${dayOf(extract.collected)}`}>
            <ul className="around-sources">
              {extract.sources.map(({ id, gives, credit, link, licence, edition }) => (
                <li key={id}><span>{gives}</span><small><a href={link} target="_blank" rel="noreferrer">{credit}</a> · {licence} · {dayOf(edition)}</small></li>
              ))}
            </ul>
            <p className="note is-quiet">Ces données sont gardées avec le projet. Elles ne changent jamais d'elles-mêmes.</p>
          </Fold>
        </>
      )}
      <button type="button" className="link" onClick={() => setIsPlacing(true)}>Choisir un autre lieu ou mettre à jour</button>
      <button type="button" className="link is-removal" onClick={() => run('Alentours retirés', removeSurroundings(settings))}>Retirer les alentours</button>
      {dialog}
      {isOnSite && <SitePlan bench={bench} onClose={() => setIsOnSite(false)} />}
    </>
  )
}

/** « 2026-12-16.0 » is an edition too. */
function dayOf(edition: string): string {
  const [year, month, day] = edition.slice(0, 10).split('-')
  return year && month && day ? `${day}/${month}/${year}` : edition
}

interface PartProps {
  extract: Extract
  around: Surroundings
  run: Run
}
interface PlacedProps extends PartProps {
  north: number | undefined
  footprint: Polygon[]
}

/** Nothing is hidden by itself: what stands where the building goes is proposed. */
function Under({ extract, around, north, footprint, run }: PlacedProps) {
  const under = useMemo(() => (north === undefined ? [] : beneath(extract, around, north, footprint)), [extract, around, north, footprint])
  if (under.length === 0) return null
  const isOne = under.length === 1
  return (
    <div className="around-ask">
      <p>{typeset(`${isOne ? 'Un élément' : `${under.length} éléments`} de la carte ${isOne ? 'est' : 'sont'} à la place du bâtiment ou ${isOne ? 'entre' : 'entrent'} dedans.`)}</p>
      <div><button type="button" className="button" onClick={() => run('Voisins masqués', hide(around, under.map(({ id }) => id)))}>{isOne ? 'Le masquer' : 'Les masquer'}</button></div>
    </div>
  )
}

/** The relief is not more precise. */
const tenths = (height: number) => height.toFixed(1).replace('.', ',')

/** Level 0.00 against the ground, in the two ways an architect knows it. One answer fills both. */
function Zero({ extract, around, north, footprint, run }: PlacedProps) {
  const { middle, low, high } = useMemo(() => {
    const placement = { at: around.at, north: north ?? 90 }
    const ground = heightsOf(extract.relief)
    const foot = standing(footprint, placement).flatMap(({ outer }) => outer).map(ground)
    const middle = ground(middleAt(footprint, placement))
    return { middle, low: Math.min(middle, ...foot), high: Math.max(middle, ...foot) }
  }, [extract, around.at, north, footprint])
  const zero = known(around.zero)
  const give = (height: number) => run('Niveau 0,00', giveZero(Math.round(height * 100) / 100))
  return (
    <>
      <h3>Niveau 0,00</h3>
      {zero === undefined && <p className="incomplete">{typeset('À quelle hauteur est votre niveau 0,00 ? Sans réponse, les alentours ne se voient pas en 3D.')}</p>}
      <NumberField label="Au-dessus du terrain" note="Au milieu du bâtiment" value={zero === undefined ? null : Math.round((zero - middle) * 100) / 100} unit="m" isPlain={zero === undefined} isSigned onChange={(next) => give(middle + next)} />
      <NumberField label="Altitude" note="Au-dessus de la mer" value={zero ?? null} unit="m" isPlain={zero === undefined} isSigned onChange={give} />
      <p className="note is-quiet">{typeset(`Sous le bâtiment, le relief de la carte va de ${tenths(low)} à ${tenths(high)}\u00a0m. Il est précis à quelques décimètres : un relevé du géomètre vaut mieux.`)}</p>
    </>
  )
}

const FIELDS = {
  storey: { label: "Hauteur d'un étage", note: (count: number) => (count === 1 ? "1 voisin dont la carte ne donne que les étages" : `${count} voisins dont la carte ne donne que les étages`) },
  building: { label: 'Hauteur des autres voisins', note: (count: number) => (count === 1 ? '1 voisin sans aucune indication' : `${count} voisins sans aucune indication`) },
  tree: { label: 'Hauteur des arbres', note: (count: number) => (count === 1 ? '1 arbre sans indication' : `${count} arbres sans indication`) },
} as const

/** The rule for what the maps do not say, once for the project. */
function Heights({ extract, around, run }: PartProps) {
  const open = useMemo(() => openHeights(extract, around), [extract, around])
  if (open.length === 0) return null
  return (
    <>
      <h3>Ce que la carte ne dit pas</h3>
      {open.map(({ field, count, value }) => (
        <NumberField
          key={field} label={FIELDS[field].label} note={FIELDS[field].note(count)} value={known(value) ?? null} unit="m" isPlain
          onChange={(next) => (next > 0 ? run(FIELDS[field].label, giveHeight(field, next)) : 'Il faut une valeur supérieure à zéro.')}
          onClear={() => run(FIELDS[field].label, giveHeight(field, null))}
        />
      ))}
      <p className="note is-quiet">Ces hauteurs sont des estimations : elles se voient dans une autre couleur. Sans réponse, seul le contour est montré.</p>
    </>
  )
}
