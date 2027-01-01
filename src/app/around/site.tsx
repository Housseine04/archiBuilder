import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { beneath } from '../../around/building'
import { correct, hide, restore, standAt } from '../../around/commands'
import { isHidden, standingOf, treeStanding } from '../../around/heights'
import type { Extract, HeightFrom } from '../../around/types'
import type { Command, Id, Surroundings } from '../../core/types'
import { known } from '../../core/values'
import type { Polygon } from '../../plan/polygon'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import type { AroundBench } from './bench'
import { Credits } from './credits'
import { Legend } from './legend'
import { middleAt, turned, type Placement, type Placing } from './placing'
import { createSiteBoard } from './site-board'
import './around.css'

/** What is drawn until the north is known: up on the plans. */
const PROVISIONAL = 90
const ZOOM_STEP = 1.5

interface SitePlanProps {
  bench: AroundBench
  onClose(): void
}

/** The building on its plot, seen from above with north up: to move it, turn it, and hide or correct a neighbour. */
export function SitePlan({ bench, onClose }: SitePlanProps) {
  const { settings } = useStore(bench.desk.state, ({ project }) => project)
  const { extract, footprint } = useStore(bench.state, (state) => state)
  const { around } = settings
  if (!around || !extract) return null
  return <Plan bench={bench} extract={extract} around={around} footprint={footprint} north={known(settings.north)} onClose={onClose} />
}

interface PlanProps extends SitePlanProps {
  extract: Extract
  around: Surroundings
  footprint: Polygon[]
  north: number | undefined
}

function Plan({ bench, extract, around, footprint, north, onClose }: PlanProps) {
  const { desk } = useWorkshop()
  const canUndo = useDesk((state) => state.canUndo)
  const canRedo = useDesk((state) => state.canRedo)
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const board = useRef<ReturnType<typeof createSiteBoard> | null>(null)
  const [selected, setSelected] = useState<Id | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const { tell, refusal } = useRefusal()
  const isOpen = north === undefined
  const placement = useMemo<Placement>(() => ({ at: around.at, north: north ?? PROVISIONAL }), [around.at, north])
  const shown = { extract, around, footprint, placement, selected, isOpen }
  const under = useMemo(() => beneath(extract, around, placement.north, footprint), [extract, around, placement, footprint])

  const run = (label: string, commands: Command[]) => {
    const reason = bench.desk.run(label, commands)
    tell(reason)
    return reason
  }
  const place = (label: string, to: Placement) => run(label, standAt(to.at, to.north))
  /** Moving leaves the north as it is, known or not. */
  const put = ({ grip, to }: Placing) => (grip === 'move' ? run('Bâtiment déplacé', standAt(to.at, null)) : place('Bâtiment tourné', to))
  const doPut = useRef(put)
  doPut.current = put

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const made = createSiteBoard(frame.current!, canvas.current!, shown, { place: (next) => void doPut.current(next), select: setSelected, placing: setPlacing })
    board.current = made
    return () => made.dispose()
  }, [extract])
  useEffect(() => board.current?.show(shown))

  const now = placing?.to ?? placement
  const [east, northward] = middleAt(footprint, now)
  const slide = (by: readonly [number, number]) => put({ grip: 'move', to: { ...placement, at: [placement.at[0] + by[0], placement.at[1] + by[1]] }, moved: 0, turned: 0, along: null })

  return (
    <dialog ref={dialog} className="around-site" aria-label="Plan du site" onCancel={(event) => { event.preventDefault(); onClose() }} onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation() }}>
      <header>
        <h2>Plan du site</h2>
        <p>Faites glisser le bâtiment pour le déplacer, son anneau pour le tourner. Touchez un voisin pour le corriger.</p>
        <div>
          <button type="button" className="icon-button" aria-label="Annuler" disabled={!canUndo} onClick={desk.undo}><Icon name="undo" /></button>
          <button type="button" className="icon-button" aria-label="Rétablir" disabled={!canRedo} onClick={desk.redo}><Icon name="redo" /></button>
        </div>
        <button type="button" className="icon-button" aria-label="Fermer le plan du site" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="around-stage">
        <div ref={frame} className="around-canvas" tabIndex={0} role="application" aria-label="Plan du site, nord en haut"><canvas ref={canvas} /></div>
        <div className="around-zoom">
          <button type="button" className="icon-button" aria-label="Agrandir" onClick={() => board.current?.zoom(ZOOM_STEP)}><Icon name="plus" /></button>
          <button type="button" className="icon-button" aria-label="Réduire" onClick={() => board.current?.zoom(1 / ZOOM_STEP)}><Icon name="minus" /></button>
          <button type="button" className="icon-button" aria-label="Revenir au bâtiment" onClick={() => board.current?.home()}><Icon name="target" /></button>
        </div>
        <Credits around={around} />
      </div>
      <div className="around-side">
        {refusal}
        {selected ? <Thing key={selected} id={selected} extract={extract} around={around} run={run} onClose={() => setSelected(null)} /> : (
          <>
            {under.length > 0 && (
              <div className="around-ask">
                <p>{typeset(under.length === 1 ? 'Un élément de la carte est à la place du bâtiment ou entre dedans. Le masquer ?' : `${under.length} éléments de la carte sont à la place du bâtiment ou entrent dedans. Les masquer ?`)}</p>
                <div>
                  <button type="button" className="button is-main" onClick={() => run('Voisins masqués', hide(under.map(({ id }) => id)))}>{under.length === 1 ? 'Masquer' : 'Tout masquer'}</button>
                  <button type="button" className="button" onClick={() => { setSelected(under[0]!.id); board.current?.seek(under[0]!.id) }}>Voir</button>
                </div>
              </div>
            )}
            <h3>Position du bâtiment</h3>
            {isOpen && (
              <div className="around-ask">
                <p>{typeset('La direction du nord n\'est pas connue. Tournez le bâtiment, ou gardez cette orientation : le nord en haut des plans.')}</p>
                <div><button type="button" className="button" onClick={() => place('Nord du projet', placement)}>Garder cette orientation</button></div>
              </div>
            )}
            <NumberField label="Vers l'est" note="Depuis le lieu choisi" value={round(east)} unit="m" isSigned onChange={(next) => slide([next - east, 0])} />
            <NumberField label="Vers le nord" value={round(northward)} unit="m" isSigned onChange={(next) => slide([0, next - northward])} />
            <NumberField
              label="Angle du nord" note="90° : en haut des plans" value={isOpen && !placing?.turned ? null : Math.round(now.north * 10) / 10} unit="deg" isPlain={isOpen}
              onChange={(next) => place('Bâtiment tourné', turned(footprint, placement, next))}
            />
            <p className="note is-quiet">Tourner le bâtiment change le nord de tout le projet : plans, soleil et façades.</p>
            <Legend extract={extract} around={around} />
          </>
        )}
      </div>
    </dialog>
  )
}

const round = (value: number) => Math.round(value * 100) / 100

const FROM: Record<HeightFrom, string> = {
  measured: 'Donnée par la carte', architect: 'Donnée par vous', storeys: 'Estimée : étages de la carte × hauteur donnée', rule: 'Estimée : votre règle pour tout le projet', unknown: 'Inconnue : seul le contour est montré',
}

interface ThingProps {
  id: Id
  extract: Extract
  around: Surroundings
  run(label: string, commands: Command[]): string | null
  onClose(): void
}

/** One neighbour or one tree: what is known of it, its height, and whether it is shown. */
function Thing({ id, extract, around, run, onClose }: ThingProps) {
  const neighbour = extract.neighbours.find((one) => one.id === id)
  const tree = extract.trees.find((one) => one.id === id)
  if (!neighbour && !tree) return null
  const { from, top } = neighbour ? standingOf(neighbour, around) : treeStanding(tree!, around)
  const isGone = isHidden(around, id)
  const name = neighbour ? 'Voisin' : 'Arbre'
  return (
    <>
      <div className="around-thing">
        <h2>{name}{neighbour?.storeys ? <small>{neighbour.storeys} {neighbour.storeys > 1 ? 'étages' : 'étage'} sur la carte</small> : null}</h2>
        <button type="button" className="icon-button" aria-label="Revenir au bâtiment" onClick={onClose}><Icon name="close" /></button>
      </div>
      {isGone ? <p className="note">Masqué. Il ne se voit plus et ne fait plus d'ombre.</p> : (
        <NumberField
          label="Hauteur" note={typeset(FROM[from])} value={from === 'unknown' ? null : round(top)} unit="m"
          onChange={(next) => (next > 0 ? run(`${name} corrigé`, correct(id, round(next))) : 'Il faut une valeur supérieure à zéro.')}
          {...(from === 'architect' && { onClear: () => run(`${name} rétabli`, restore([id])) })}
        />
      )}
      <div className="around-acts">
        {isGone || from === 'architect' ? <button type="button" className="button" onClick={() => run(`${name} rétabli`, restore([id]))}>Comme sur la carte</button> : null}
        {!isGone && <button type="button" className="button" onClick={() => run(`${name} masqué`, hide([id]))}>Masquer</button>}
      </div>
    </>
  )
}
