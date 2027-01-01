import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { beneath, isOnBuilding } from '../../around/building'
import { changed, hasLostFaces, isOwn, shapeFrom } from '../../around/changes'
import { correct, forgetHeight, hide, remove, restore, showAgain, standAt } from '../../around/commands'
import { addCorner, lengthOf, outlineOf, removeCorner, sideLength, type Done } from '../../around/gestures'
import { isHidden, standingOf, treeStanding } from '../../around/heights'
import type { Extract, HeightFrom } from '../../around/types'
import type { Command, Id, SiteOutline, Surroundings } from '../../core/types'
import { find, known } from '../../core/values'
import { sideOf } from '../../edit/moving/figures'
import { middleOf, minus } from '../../edit/plane'
import type { Polygon } from '../../plan/polygon'
import { useDesk, useWorkshop } from '../context'
import { DOUBT, typeset } from '../number'
import { Icon } from '../parts/icons'
import { Choice } from '../parts/choice'
import { LinesHere } from '../online/frame'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import type { AroundBench } from './bench'
import { Credits } from './credits'
import { Legend } from './legend'
import { middleAt, turned, type Placement, type Placing } from './placing'
import { createSiteBoard } from './site-board'
import type { Drawing, Tool } from './site-hand'
import { endsOf, type Part } from './site-shaping'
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
  const [picked, setPicked] = useState<{ id: Id; part: Part | null } | null>(null)
  const [tool, setTool] = useState<Tool | null>(null)
  const [height, setHeight] = useState<number | null>(null)
  const [drawing, setDrawing] = useState<Drawing>(NO_DRAWING)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const { tell, refusal } = useRefusal()
  const isOpen = north === undefined
  const placement = useMemo<Placement>(() => ({ at: around.at, north: north ?? PROVISIONAL }), [around.at, north])
  // What an undo took away is not chosen any more. A redo brings it back as it was.
  const chosen = useMemo(() => {
    const { neighbours, trees } = changed(extract, around)
    return picked && [...neighbours, ...trees].some(({ id }) => id === picked.id) ? picked : null
  }, [extract, around, picked])
  const selected = chosen?.id ?? null
  const shown = { extract, around, footprint, placement, selected, part: chosen?.part ?? null, tool, height, isOpen }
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
  const select = (id: Id | null, part: Part | null = null) => setPicked(id === null ? null : { id, part })
  // While a building is being drawn, « Annuler » takes back its last corner, and nothing once none is left: never a change of before, which is out of sight.
  const isDrawing = tool === 'building'
  const take = (next: Tool | null) => {
    tell(null)
    setTool(next)
    setHeight(null)
    if (next) setPicked(null)
  }

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const made = createSiteBoard(frame.current!, canvas.current!, shown, {
      place: (next) => void doPut.current(next), select, placing: setPlacing, run, refuse: tell, drawing: setDrawing,
      added(id) {
        setTool(null)
        select(id)
      },
    })
    board.current = made
    return () => made.dispose()
  }, [extract])
  useEffect(() => board.current?.show(shown))

  const now = placing?.to ?? placement
  const [east, northward] = middleAt(footprint, now)
  const slide = (by: readonly [number, number]) => put({ grip: 'move', to: { ...placement, at: [placement.at[0] + by[0], placement.at[1] + by[1]] }, moved: 0, turned: 0, along: null })

  return (
    <dialog
      ref={dialog} className="around-site" aria-label="Plan du site"
      onKeyDown={(event) => {
        const key = event.key.toLowerCase()
        if (event.key === 'Escape') event.stopPropagation()
        else if (isDrawing && (event.metaKey || event.ctrlKey) && (key === 'z' || key === 'y') && !(event.target instanceof HTMLInputElement)) {
          event.preventDefault()
          event.stopPropagation()
          if (key === 'z' && !event.shiftKey) board.current?.back()
        }
      }}
      // The browser closes it by itself at a second Escape that follows no touch.
      onClose={onClose}
      // Escape first takes back what is being drawn, then leaves the tool, then the plan.
      onCancel={(event) => {
        event.preventDefault()
        if (!tool) onClose()
        else if (!board.current?.back()) take(null)
      }}
    >
      <header>
        <h2>Plan du site</h2>
        <p>Pencil ou souris : faites glisser le bâtiment pour le déplacer, son anneau pour le tourner. Touchez un voisin ou un arbre pour le changer.</p>
        <div>
          <button type="button" className="icon-button" aria-label="Annuler" disabled={isDrawing ? drawing.corners === 0 : !canUndo} onClick={isDrawing ? () => board.current?.back() : desk.undo}><Icon name="undo" /></button>
          <button type="button" className="icon-button" aria-label="Rétablir" disabled={isDrawing || !canRedo} onClick={desk.redo}><Icon name="redo" /></button>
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
        <LinesHere />
      </div>
      <div className="around-side">
        {refusal}
        {tool ? (
          <Adding tool={tool} drawing={drawing} height={height} onHeight={setHeight} onType={(field, value) => board.current?.type(field, value) ?? null} onBack={() => board.current?.back()} onClose={() => board.current?.close()} onLeave={() => take(null)} />
        ) : chosen ? (
          <Thing
            key={chosen.id} id={chosen.id} part={chosen.part} extract={extract} around={around} isOnBuilding={isOnBuilding(extract, around, placement.north, footprint, chosen.id)}
            run={run} refuse={tell} onPart={(part) => select(chosen.id, part)} onClose={() => select(null)}
          />
        ) : (
          <>
            {under.length > 0 && (
              <div className="around-ask">
                <p>{typeset(under.length === 1 ? 'Un élément de la carte est à la place du bâtiment ou entre dedans. Le masquer ?' : `${under.length} éléments de la carte sont à la place du bâtiment ou entrent dedans. Les masquer ?`)}</p>
                <div>
                  <button type="button" className="button is-main" onClick={() => run('Voisins masqués', hide(around, under.map(({ id }) => id)))}>{under.length === 1 ? 'Masquer' : 'Tout masquer'}</button>
                  <button type="button" className="button" onClick={() => { select(under[0]!.id); board.current?.seek(under[0]!.id) }}>Voir</button>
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
            <h3>Ce que la carte n'a pas</h3>
            <div className="around-acts">
              <button type="button" className="button" onClick={() => take('building')}>Ajouter un bâtiment</button>
              <button type="button" className="button" onClick={() => take('tree')}>Ajouter un arbre</button>
            </div>
            <p className="note is-quiet">Un voisin absent de la carte, ou un bâtiment en projet à côté du vôtre.</p>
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

interface AddingProps {
  tool: Tool
  drawing: Drawing
  height: number | null
  onHeight(height: number | null): void
  onType(field: string, value: number): string | null
  onBack(): void
  onClose(): void
  onLeave(): void
}

const NO_DRAWING: Drawing = { corners: 0, entries: [] }
const POSITIVE = 'Il faut une valeur supérieure à zéro.'

/** What is being added: the corners of a building one after the other, or the place of a tree. */
function Adding({ tool, drawing: { corners, entries }, height, onHeight, onType, onBack, onClose, onLeave }: AddingProps) {
  const isBuilding = tool === 'building'
  const next = corners === 0 ? 'Touchez ses angles un à un sur le plan. Avec le Pencil ou la souris, vous pouvez aussi glisser pour tracer un rectangle.'
    : corners < 3 ? "Touchez l'angle suivant." : "Touchez l'angle suivant, ou le premier à nouveau pour fermer le contour."
  return (
    <>
      <div className="around-thing">
        <h2>{isBuilding ? 'Nouveau bâtiment' : 'Nouvel arbre'}</h2>
        <button type="button" className="icon-button" aria-label="Abandonner" onClick={onLeave}><Icon name="close" /></button>
      </div>
      <p className="note" role="status">{typeset(isBuilding ? next : "Touchez l'endroit de l'arbre sur le plan. Sa hauteur se donne ensuite.")}</p>
      {isBuilding && (
        <>
          <div className="around-acts is-first">
            <button type="button" className="button is-main" disabled={corners < 3} onClick={onClose}>Fermer le contour</button>
            <button type="button" className="button" disabled={corners === 0} onClick={onBack}>Retirer le dernier angle</button>
          </div>
          {entries.map(({ field, label, unit, value }) => <NumberField key={field} label={label} value={value === null ? null : round(value)} unit={unit} isPlain onChange={(typed) => onType(field, typed)} />)}
          <NumberField
            label="Hauteur" note="Peut attendre : seul le contour est alors montré" value={height} unit="m" isPlain
            onChange={(typed) => (typed > 0 ? (onHeight(round(typed)), null) : POSITIVE)} onClear={() => (onHeight(null), null)}
          />
        </>
      )}
    </>
  )
}

interface ThingProps {
  id: Id
  /** The corner or the side that was touched last. */
  part: Part | null
  extract: Extract
  around: Surroundings
  /** It is a building of the architect that stands where the building of the project goes. */
  isOnBuilding: boolean
  run(label: string, commands: Command[]): string | null
  /** Says why a button did nothing. */
  refuse(reason: string): void
  onPart(part: Part | null): void
  onClose(): void
}

/** One neighbour or one tree: what is known of it, its height, its outline, and whether it is shown. */
function Thing({ id, part, extract, around, isOnBuilding: isOver, run, refuse, onPart, onClose }: ThingProps) {
  const { neighbours, trees } = changed(extract, around)
  const neighbour = neighbours.find((one) => one.id === id)
  const tree = trees.find((one) => one.id === id)
  if (!neighbour && !tree) return null
  const { from, top } = neighbour ? standingOf(neighbour, around) : treeStanding(tree!, around)
  const isGone = isHidden(around, id)
  const isAdded = isOwn(around, id)
  const name = neighbour ? (isAdded ? 'Bâtiment ajouté' : 'Voisin') : isAdded ? 'Arbre ajouté' : 'Arbre'
  const outline = neighbour && !isGone ? outlineOf({ extract, around }, id) : undefined
  return (
    <>
      <div className="around-thing">
        <h2>{name}{neighbour?.storeys ? <small>{neighbour.storeys} {neighbour.storeys > 1 ? 'étages' : 'étage'} sur la carte</small> : null}</h2>
        <button type="button" className="icon-button" aria-label="Désélectionner" onClick={onClose}><Icon name="close" /></button>
      </div>
      {isGone ? <p className="note">Masqué. Il ne se voit plus et ne fait plus d'ombre.</p> : (
        <NumberField
          label="Hauteur" note={typeset(FROM[from])} value={from === 'unknown' ? null : round(top)} unit="m" doubtful={DOUBT.level}
          onChange={(next) => (next > 0 ? run(`${name} : hauteur`, correct(around, id, round(next))) : POSITIVE)}
          {...(from === 'architect' && { onClear: () => run(`${name} : hauteur`, forgetHeight(around, id)) })}
        />
      )}
      {outline && <Shape id={id} part={part} outline={outline} extract={extract} around={around} run={run} refuse={refuse} onPart={onPart} />}
      {isOver && <p className="note">{typeset('Il est à la place de votre bâtiment, ou entre dedans.')}</p>}
      {tree && !isGone && <p className="note is-quiet">Tirez l'arbre pour le déplacer.</p>}
      {hasLostFaces(extract, around, id) && <p className="note">{typeset('Redessiné, il perd ses vraies faces : c\'est un volume simple, de sa hauteur.')}</p>}
      <div className="around-acts">
        {isAdded ? <button type="button" className="button is-removal" onClick={() => { if (run(`${name} supprimé`, remove(around, id)) === null) onClose() }}>Supprimer</button> : (
          <>
            {find(around.corrections, id) ? <button type="button" className="button" onClick={() => run(`${name} comme sur la carte`, restore([id]))}>Comme sur la carte</button> : null}
            {isGone
              ? <button type="button" className="button" onClick={() => run(`${name} montré`, showAgain(around, [id]))}>Montrer à nouveau</button>
              : <button type="button" className="button" onClick={() => run(`${name} masqué`, hide(around, [id]))}>Masquer</button>}
          </>
        )}
      </div>
      {!isAdded && shapeFrom(around, id) === 'architect' && !isGone && <p className="note is-quiet">{neighbour ? 'Son contour ou sa place viennent de vous, et non plus de la carte.' : 'Sa place vient de vous, et non plus de la carte.'}</p>}
    </>
  )
}

interface ShapeProps extends Pick<ThingProps, 'id' | 'part' | 'extract' | 'around' | 'run' | 'refuse' | 'onPart'> {
  outline: SiteOutline
}

const STAYS = ['start', 'end'] as const

/** The outline of a neighbour: the length of the side that was touched, and its corners. */
function Shape({ id, part, outline, extract, around, run, refuse, onPart }: ShapeProps) {
  const [stays, setStays] = useState<(typeof STAYS)[number]>('start')
  const site = { extract, around }
  const ends = part && endsOf(outline, part.at)
  const redraw = (label: string, made: Done<SiteOutline>) => ('refused' in made ? made.refused : run(label, made.commands))
  /** A button has no place of its own to say why it did nothing. */
  const press = (label: string, made: Done<SiteOutline>) => {
    if ('refused' in made) refuse(made.refused)
    return redraw(label, made) === null
  }
  if (!part || !ends) return <p className="note is-quiet">{typeset('Tirez-le pour le déplacer, tirez un angle ou un côté pour changer son contour. Touchez un côté pour donner sa longueur.')}</p>
  if (part.kind === 'corner') {
    return (
      <div className="around-acts">
        <button type="button" className="button" onClick={() => { if (press('Angle du voisin retiré', removeCorner(site, id, part.at))) onPart(null) }}>Retirer cet angle</button>
      </div>
    )
  }
  const [from, to] = ends
  const names = [sideOf(minus(from, to)), sideOf(minus(to, from))]
  return (
    <>
      <NumberField
        label="Longueur du côté" value={round(lengthOf(outline, part.at) ?? 0)} unit="m"
        onChange={(next) => (next > 0 ? redraw('Côté du voisin : longueur', sideLength(site, id, part.at, next, stays)) : POSITIVE)}
      />
      <small className="around-stays">Le bout qui reste en place</small>
      <Choice<(typeof STAYS)[number]> label="Le bout qui reste en place" options={STAYS.map((value, i) => ({ value, name: names[i]! }))} value={stays} onChange={setStays} />
      <div className="around-acts">
        <button type="button" className="button" onClick={() => { if (press('Angle ajouté au voisin', addCorner(site, id, part.at, middleOf(from, to)))) onPart({ kind: 'corner', at: { ...part.at, corner: part.at.corner + 1 } }) }}>Ajouter un angle au milieu</button>
      </div>
    </>
  )
}
