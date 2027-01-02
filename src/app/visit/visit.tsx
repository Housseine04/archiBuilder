import { useEffect, useRef, useState } from 'react'
import { storeysOf } from '../../core/storeys'
import type { Id, Point, Storey } from '../../core/types'
import { find } from '../../core/values'
import type { Visitor } from '../../view/types'
import { useDesk, useStage, useWorkshop } from '../context'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import type { StoreyMap } from '../worker/messages'
import { Pad } from './pad'
import './visit.css'

/** Air around the small plan, in metres. */
const EDGE = 0.8
/** A start is kept to the centimetre and to the degree. Who stands this near, in metres and in degrees, is there. */
const THERE = { near: 0.05, turned: 2 }

/** On top of the picture during a visit: where one is, how to walk, and the way out. Who may change the project also chooses where the visits begin. */
export function Visit({ canChoose = false }: { canChoose?: boolean }) {
  const { stage } = useWorkshop()
  const { elements, storeys } = useDesk((state) => state.project)
  const visitor = useStage((state) => state.visitor)
  const room = visitor?.room ? find(elements, visitor.room) : undefined
  const storey = visitor?.storey ? find(storeys, visitor.storey) : undefined
  const hasMoved = useHasMoved(visitor?.at)
  const way = useRef<HTMLButtonElement>(null)
  // The keyboard is on the way out, then again on the tab that led inside: the bar is back before this runs.
  useEffect(() => {
    way.current?.focus({ preventScroll: true })
    return () => document.getElementById('tab-visit')?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const listen = (event: KeyboardEvent) => { if (event.key === 'Escape') stage.leave() }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [stage])
  return (
    <div className="visit">
      <button ref={way} type="button" className="visit-leave" onClick={stage.leave}><Icon name="back" />Quitter la visite</button>
      <p className="visit-place" role="status">{room?.name ?? 'Dehors'}{storey && <span>{storey.name}</span>}</p>
      {storey && <SmallPlan storey={storey.id} canChoose={canChoose} />}
      <Pad />
      {!hasMoved && <p className="visit-hint">Glissez pour regarder, touchez le sol pour y aller</p>}
    </div>
  )
}

/** The hint goes away with the first steps. */
function useHasMoved(at: readonly [number, number, number] | undefined): boolean {
  const first = useRef(at)
  const [hasMoved, setHasMoved] = useState(false)
  useEffect(() => {
    first.current ??= at
    if (at && first.current && Math.hypot(at[0] - first.current[0], at[1] - first.current[1]) > 0.5) setHasMoved(true)
  }, [at])
  return hasMoved
}

function SmallPlan({ storey, canChoose }: { storey: Id; canChoose: boolean }) {
  const { desk, stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const visitor = useStage((state) => state.visitor)
  const [maps, setMaps] = useState<Record<Id, StoreyMap | null>>({})
  const { tell, refusal } = useRefusal()
  const map = maps[storey]
  const start = find(project.storeys, storey)?.visit
  const isThere = start !== undefined && visitor !== null
    && Math.hypot(visitor.at[0] - start.at[0], visitor.at[1] - start.at[1]) <= THERE.near && Math.abs(((visitor.heading - start.towards + 540) % 360) - 180) <= THERE.turned

  useEffect(() => {
    if (map !== undefined) return
    let isGone = false
    desk.ask('map', { storey }).then((made) => { if (!isGone) setMaps((known) => ({ ...known, [storey]: made })) }, () => undefined)
    return () => { isGone = true }
  }, [desk, storey, map])

  function jump(event: React.MouseEvent<SVGSVGElement>) {
    if (!map) return
    const box = event.currentTarget.getBoundingClientRect()
    const scale = Math.max((map.width + 2 * EDGE) / box.width, (map.height + 2 * EDGE) / box.height)
    const [x, y] = [(event.clientX - box.left - box.width / 2) * scale + map.width / 2, (event.clientY - box.top - box.height / 2) * scale + map.height / 2]
    stage.enter(storey, [x - map.origin[0], map.origin[1] - y] as Point)
  }

  const keep = (to: Storey['visit'] | null) =>
    tell(desk.run(to ? 'Départ de la visite' : 'Départ de la visite retiré', [{ do: 'set', in: 'storeys', id: storey, field: ['visit'], to }]))
  /** Pressed again where the visits begin, the button takes the start away. */
  const here = ({ at: [x, y], heading }: Visitor): Storey['visit'] | null =>
    (isThere ? null : { at: [Math.round(x * 100) / 100, Math.round(y * 100) / 100], towards: ((Math.round(heading) % 360) + 360) % 360 })

  return (
    <div className="map">
      {map && (
        <svg className="map-plan" viewBox={`${-EDGE} ${-EDGE} ${map.width + 2 * EDGE} ${map.height + 2 * EDGE}`} role="img" aria-label={`Plan ${project.storeys[storey]?.name ?? ''} : toucher pour s'y rendre`} onClick={jump}>
          <path className="map-solid" d={map.solid} />
          <path className="map-lines" d={map.lines} />
          {canChoose && start && (
            <path
              className="map-start" transform={`translate(${map.origin[0] + start.at[0]} ${map.origin[1] - start.at[1]}) rotate(${-start.towards})`}
              d="M.66 0A.66 .66 0 1 0 -.66 0A.66 .66 0 1 0 .66 0ZM.44 0A.44 .44 0 1 1 -.44 0A.44 .44 0 1 1 .44 0ZM.95 -.5 1.65 0 .95 .5Z"
            />
          )}
          {visitor && (
            <g className="map-visitor" transform={`translate(${map.origin[0] + visitor.at[0]} ${map.origin[1] - visitor.at[1]}) rotate(${-visitor.heading})`}>
              <path d="M0 0 3.4 -1.9A3.9 3.9 0 0 1 3.4 1.9Z" />
              <circle r="0.42" />
            </g>
          )}
        </svg>
      )}
      <div className="map-storeys" role="group" aria-label="Aller à l'étage">
        {storeysOf(project).map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === storey} onClick={() => stage.enter(id)}>{name}</button>
        ))}
      </div>
      {canChoose && (visitor?.room || start) && (
        <div className="map-start-ways" role="group" aria-label="Départ de la visite">
          {visitor?.room && <button type="button" aria-pressed={isThere} onClick={() => keep(here(visitor))}>Commencer ici</button>}
          {start && <button type="button" onClick={() => keep(null)}>Retirer le départ</button>}
        </div>
      )}
      {refusal}
    </div>
  )
}
