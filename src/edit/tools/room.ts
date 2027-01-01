import { elementName, quoted } from '../../core/french'
import type { Id, Point, Room } from '../../core/types'
import type { Polygon } from '../../plan'
import { looseEnds } from '../../plan/misses'
import { contains } from '../../plan/polygon'
import { cleaned } from '../plane'
import { ghost } from '../ghost'
import type { MakeTool, View } from '../tool'
import type { Overlay, Touch } from '../types'

const NO_NAME = "Donnez d'abord un nom à la pièce."
const IN_WALL = 'Touchez un endroit libre, hors des murs.'
const OPEN = "Cet endroit n'est pas fermé par des murs."
const LOOSE = 'Les murs qui ne touchent rien sont entourés.'
const OPEN_TERRACE = "Cet endroit n'est pas fermé par des murs, des garde-corps ou le bord d'une dalle."

/** Names the closed place that is touched. */
export const roomTool: MakeTool = (bench) => {
  let hand: Touch | null = null
  let isPressed = false
  /** The ends of walls that may leave open the place that was touched. */
  let loose: Overlay[] = []

  function spaceAt(at: Point): Polygon | { problem: string } {
    const scene = bench.scene()
    const { use } = bench.choices().room
    if ([...scene.outlines().values()].some((wall) => contains(wall, at))) return { problem: IN_WALL }
    return scene.closed[use]().faceAt(at) ?? { problem: use === 'terrace' ? OPEN_TERRACE : OPEN }
  }

  const neighbour = (space: Polygon): Room | undefined => {
    const { project, placed } = bench.scene()
    return placed.flatMap(({ id, type }) => (type === 'room' ? [project.elements[id] as Room] : [])).find(({ at }) => contains(space, at))
  }

  return {
    view(): View {
      const name = bench.choices().room.name.trim()
      const start = name === '' ? NO_NAME : `Touchez l'intérieur de la pièce ${quoted(name)}.`
      if (!hand) return { isDrawing: false, overlay: loose, entries: [], hint: start }
      const space = spaceAt(hand.at)
      if ('problem' in space) return { isDrawing: false, overlay: loose, entries: [], hint: name === '' ? NO_NAME : space.problem }
      const other = neighbour(space)
      return {
        isDrawing: false, entries: [], overlay: [ghost([space.outer, ...space.holes])],
        hint: other ? `Attention : ${elementName(bench.scene().project, other)} est déjà dans cet espace, et sa surface sera comptée deux fois.` : start,
      }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = touch
      isPressed = true
      loose = []
    },
    move(touch) {
      if (isPressed) hand = touch
    },
    up(touch) {
      if (!isPressed) return
      isPressed = false
      hand = null
      const { name, use } = bench.choices().room
      const space = spaceAt(touch.at)
      if (name.trim() === '') return bench.refuse(NO_NAME)
      if ('problem' in space) {
        if (space.problem !== IN_WALL) loose = looseEnds(bench.scene().joined()).map((at) => ({ kind: 'fault', at }))
        return bench.refuse(loose.length > 0 ? `${space.problem} ${LOOSE}` : space.problem)
      }
      const id: Id = bench.id('room')
      const room: Room = { id, type: 'room', storey: bench.scene().storey, name: name.trim(), at: cleaned(touch.at), use }
      if (bench.put(`Nommer la pièce ${quoted(room.name!)}`, [room])) bench.select([id])
    },
    abandon() {
      hand = null
      isPressed = false
    },
    type: () => null,
    finish() {},
    back: () => false,
    changed() {
      loose = []
    },
  }
}
