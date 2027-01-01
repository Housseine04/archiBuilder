import { elementName, metres, squareMetres } from '../../core/french'
import { lengthOf } from '../../core/geometry'
import { pointAt } from '../../core/path'
import type { Id, Limit, Point, Project, Room } from '../../core/types'
import { find } from '../../core/values'
import type { RoomShape } from '../../plan'
import { contains } from '../../plan/polygon'

/** How far from the line one looks at the room on each side of it, in metres. */
const BESIDE = 0.02

/** The rooms on the left and on the right of a limit. */
export function roomsBeside(project: Project, { path, storey }: Limit, rooms: ReadonlyMap<Id, RoomShape>): [RoomShape | undefined, RoomShape | undefined] {
  const { at: [x, y], direction: [dx, dy] } = pointAt(path, lengthOf(path) / 2)
  const at = (side: number) => {
    const point: Point = [x - dy * side * BESIDE, y + dx * side * BESIDE]
    return [...rooms.values()].find(({ id, boundary }) => find(project.elements, id)?.storey === storey && boundary && contains(boundary, point))
  }
  return [at(1), at(-1)]
}

/** What a limit between two rooms separates. */
export function LimitDetails({ project, limit, rooms }: { project: Project; limit: Limit; rooms: ReadonlyMap<Id, RoomShape> }) {
  const sides = roomsBeside(project, limit, rooms)
  const isSame = sides[0] !== undefined && sides[0].id === sides[1]?.id
  return (
    <section>
      <div className="field"><span>Longueur</span><span>{metres(lengthOf(limit.path))}</span></div>
      {isSame ? <p className="incomplete">Cette limite ne sépare encore rien : menez ses deux bouts jusqu'à un mur.</p> : sides.map((side, i) => (
        <div key={i} className="field">
          <span>{side ? nameOf(project, side.id) : 'Un espace sans nom'}</span>
          <span className="figure">{side?.area ? squareMetres(side.area) : ''}</span>
        </div>
      ))}
      <p className="note is-quiet">Une limite partage les surfaces. Elle se voit sur les plans, en trait mixte, et jamais en 3D.</p>
    </section>
  )
}

const nameOf = (project: Project, id: Id) => { const room = find(project.elements, id) as Room; return room.name ?? elementName(project, room) }
