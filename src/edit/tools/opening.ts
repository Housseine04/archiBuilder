import { find, resolve } from '../../core/values'
import type { Id, Opening } from '../../core/types'
import { given } from '../change'
import { ghostsOf } from '../ghost'
import { figuresOf, typedOn } from '../moving/figures'
import { freeAround, openingProblem, settled, wallUnder } from '../openings'
import { placeAlong, pointOn, type WallPlace } from '../scene'
import type { MakeTool, View } from '../tool'
import type { Overlay, Touch } from '../types'
import { theElement } from '../words'

const SIZES = ['width', 'height', 'sill'] as const
const NO_WALL = 'Touchez un mur.'
const UNKNOWN_WIDTH = "Sa largeur n'est pas donnée : elle restera à préciser."

/** An opening that follows the hand along the walls, and is placed where the hand lets go. */
export const openingTool: MakeTool = (bench) => {
  let hand: Touch | null = null
  let isPressed = false
  /** While the hand is on the plan, the opening stays on the wall that was touched unless there is another one under it. */
  let last: WallPlace | null = null
  /** The opening that was placed last. */
  let placed: Id | null = null

  function next(): { opening: Opening; place: WallPlace; isMiddle: boolean } | null {
    if (!hand) return null
    const scene = bench.scene()
    const place = wallUnder(scene, hand) ?? (isPressed && last ? (scene.walls.get(last.wall.id) ?? null) : null)
    if (!place) return null
    const { along, aside } = placeAlong(place, hand.at)
    const { leaf, panels, ...choice } = bench.choices().opening
    const opening: Opening = {
      id: 'new-opening', type: 'opening', storey: scene.storey, wall: place.wall.id, ...choice, position: given(0),
      ...(resolve(scene.project, choice.width) === undefined && { anchor: 'middle' }),
      ...(choice.kind === 'door' && { leaf: leafAt(place, along, aside, leaf) }),
      ...((choice.kind === 'window' || choice.kind === 'glazed') && panels && { panels }),
    }
    const { from, isMiddle } = settled(scene, place, opening, along, hand)
    return { opening: { ...opening, position: given(from) }, place, isMiddle }
  }

  /**
   * A door opens on the side where the hand is, with its hinge towards the nearest corner or opening. The choice of the
   * architect turns both round.
   */
  function leafAt(place: WallPlace, along: number, aside: number, chosen: Opening['leaf']): NonNullable<Opening['leaf']> {
    const free = freeAround(bench.scene(), place, along, along)
    const isNearStart = along - free.from <= free.to - along
    const isLeft = aside >= (place.left + place.right) / 2
    return {
      hinge: isNearStart === (chosen?.hinge !== 'end') ? 'start' : 'end',
      side: isLeft === (chosen?.side !== 'right') ? 'left' : 'right',
      ...(chosen?.double && { double: true }),
    }
  }

  function keep(opening: Opening): string | null {
    const scene = bench.scene()
    const problem = openingProblem(scene, scene.walls.get(opening.wall)!, opening)
    if (problem) return problem
    const id = bench.id('opening')
    if (!bench.put(`Placer ${theElement(opening)}`, [{ ...opening, id }])) return null
    bench.select([id])
    placed = id
    return null
  }

  return {
    view(): View {
      const found = next()
      if (!found) return { isDrawing: false, overlay: [], entries: [], hint: NO_WALL }
      const { opening, place, isMiddle } = found
      const scene = bench.scene()
      const problem = openingProblem(scene, place, opening)
      const width = resolve(scene.project, opening.width)
      const { marks, entries } = figuresOf(scene, opening)
      const middle: Overlay[] = isMiddle ? [{ kind: 'snap', at: pointOn(place, (resolve(scene.project, opening.position) ?? 0) + (width ?? 0) / 2).at, to: 'middle' }] : []
      return {
        isDrawing: false, entries, refusal: problem ?? undefined, overlay: [...ghostsOf(scene, [opening], problem !== null), ...marks, ...middle],
        hint: `${isPressed ? 'Relâchez' : 'Touchez'} pour poser ${theElement(opening)}.${width === undefined ? ` ${UNKNOWN_WIDTH}` : ''}`,
      }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = touch
      isPressed = true
      last = wallUnder(bench.scene(), touch) ?? null
    },
    move(touch) {
      if (!isPressed) return
      hand = touch
      last = wallUnder(bench.scene(), touch) ?? last
    },
    up(touch) {
      if (!isPressed) return
      hand = touch
      const found = next()
      isPressed = false
      hand = null
      const problem = found ? keep(found.opening) : NO_WALL
      if (problem) bench.refuse(problem)
    },
    abandon() {
      hand = null
      isPressed = false
    },
    type(field, value) {
      const found = next()
      if (!found) return null
      const typed = typedOn(bench.scene(), found.opening, { field, value })
      if (typeof typed === 'string') return typed
      const problem = keep(typed[0] as Opening)
      if (!problem) this.abandon()
      return problem
    },
    finish() {},
    back: () => false,
    changed() {},
    /** As long as the opening that was just placed is selected, what was a question for it is answered too. */
    chosen() {
      const { project } = bench.scene()
      const opening = placed !== null && bench.selected().includes(placed) ? find(project.elements, placed) : undefined
      const choice = bench.choices().opening
      if (opening?.type !== 'opening' || opening.kind !== choice.kind) return
      const answered = SIZES.filter((field) => resolve(project, opening[field]) === undefined && resolve(project, choice[field]) !== undefined)
      if (answered.length === 0) return
      bench.put(`Compléter ${theElement(opening)}`, [{ ...opening, ...Object.fromEntries(answered.map((field) => [field, choice[field]])) }])
    },
  }
}
