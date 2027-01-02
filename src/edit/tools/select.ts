import type { Command, Element, Id, Point, SectionLine } from '../../core/types'
import { find } from '../../core/values'
import { commandsFor, sectionCommands } from '../change'
import { contourOf, ghostsOf } from '../ghost'
import { holeAt } from '../holes'
import { STILL } from '../limits'
import { endThatStays, figuresOf, typedOn } from '../moving/figures'
import { handlesOf, movementOf, type Change, type Grab, type Handle } from '../moving/grab'
import { under } from '../pick'
import { gap, minus, nearest, plus, times } from '../plane'
import type { Scene } from '../scene'
import type { Bench, MakeTool, View } from '../tool'
import type { Overlay, Touch, Typed } from '../types'
import { holeWords, theElement } from '../words'

/** What the hand does since it touched the plan. */
type Stroke =
  | { kind: 'move'; press: Touch; to(hand: Touch): Change; isOnHandle: boolean; hasMoved: boolean }
  | { kind: 'frame'; press: Touch; hasMoved: boolean; before: readonly Id[]; hole: number | null }

export const selectTool: MakeTool = (bench) => {
  let stroke: Stroke | null = null
  let hand: Touch | null = null
  /** The figure that is being typed. */
  let typed: Typed | null = null

  const only = (): Element | undefined => {
    const [id, ...others] = bench.selected()
    return id !== undefined && others.length === 0 ? find(bench.scene().project.elements, id) : undefined
  }
  const changeNow = () => (stroke?.kind === 'move' && stroke.hasMoved && hand ? stroke.to(hand) : null)

  function grabAt(touch: Touch): { grab: Grab; isOnHandle: boolean } | null {
    const [scene, selected] = [bench.scene(), bench.selected()]
    const handle = handleAt(handlesOf(scene, selected), touch)
    if (handle) return { grab: handle.grab, isOnHandle: true }
    // What stands on a selected floor is not the floor.
    const isTaken = under(scene, touch).some(({ id, isGround }, _, [top]) => selected.includes(id) && isGround === top!.isGround)
    return isTaken ? { grab: { kind: 'whole' }, isOnHandle: false } : null
  }

  return {
    view(): View {
      const scene = bench.scene()
      const change = changeNow()
      if (change) {
        return {
          isDrawing: false, hovered: null, entries: change.entries, hint: change.notice ?? 'Relâchez pour garder ce changement.', refusal: change.problem ?? undefined,
          overlay: [...ghostsOf(scene, change.elements, change.problem !== null), ...change.marks],
        }
      }
      if (stroke?.kind === 'frame' && stroke.hasMoved && hand) {
        return { isDrawing: false, hovered: null, entries: [], hint: 'Relâchez pour choisir tout ce qui est dans le cadre.', overlay: [{ kind: 'line', points: frameOf(stroke.press.at, hand.at), closed: true, look: 'guide' }] }
      }
      const [element, selected] = [only(), bench.selected()]
      const ahead = element && typed ? typedOn(scene, element, typed) : []
      if (element && ahead.length > 0) {
        const isRefused = typeof ahead === 'string'
        const figures = figuresOf(scene, element)
        const next = isRefused ? [] : ahead
        const still = endThatStays(scene, element, typed!)
        return {
          isDrawing: false, hovered: null, entries: figures.entries, hint: 'Validez pour garder ce qui est montré.', refusal: isRefused ? ahead : undefined,
          overlay: [...ghostsOf(scene, next), ...(isRefused ? figures : figuresOf(scene, next.find(({ id }) => id === element.id) ?? element, next)).marks, ...(still ? [{ kind: 'snap', at: still, to: 'end' } satisfies Overlay] : [])],
        }
      }
      const hovered = hand ? (under(scene, hand)[0]?.id ?? null) : null
      const figures = element ? figuresOf(scene, element) : { marks: [], entries: [] }
      return {
        isDrawing: false, hovered, entries: figures.entries, hint: bench.hole() === null ? hintFor(element, selected) : holeWords(element?.type).isChosen,
        overlay: [
          ...(hovered !== null && !selected.includes(hovered) ? contourOf(scene, hovered, 'hovered') : []),
          ...figures.marks,
          ...handlesOf(scene, selected).map(({ at, shape, grab }): Overlay => ({ kind: 'handle', at, shape, id: nameOf(grab) })),
        ],
      }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = touch
      typed = null
      const taken = touch.isStraight ? null : grabAt(touch)
      if (taken) stroke = { kind: 'move', press: touch, to: movementOf(bench.scene(), bench.selected(), taken.grab, touch), isOnHandle: taken.isOnHandle, hasMoved: false }
      else {
        const before = bench.selected()
        const hole = holeAt(bench.scene(), before, touch)
        const isNew = hole !== null && hole !== bench.hole()
        if (!isNew) bench.select(chosenAt(bench.scene(), before, touch))
        stroke = { kind: 'frame', press: touch, hasMoved: false, before: touch.isStraight ? before : [], hole: isNew ? hole : null }
      }
    },
    move(touch) {
      if (!stroke) return
      hand = touch
      stroke.hasMoved ||= gap(touch.at, stroke.press.at) > touch.reach * STILL
      if (stroke.kind === 'frame' && stroke.hasMoved) bench.select([...new Set([...stroke.before, ...within(bench.scene(), stroke.press.at, touch.at)])])
    },
    up(touch) {
      if (!stroke) return
      const [done, last] = [stroke, { ...touch }]
      if (done.hasMoved) hand = last
      const change = changeNow()
      stroke = null
      if (change) {
        if (change.problem) bench.refuse(change.problem)
        else keep(bench, change)
      } else if (done.kind === 'frame' && !done.hasMoved && done.hole !== null) bench.chooseHole(done.hole)
      else if (done.kind === 'move' && !done.isOnHandle) bench.select(nextUnder(bench.scene(), bench.selected(), done.press))
    },
    abandon() {
      if (stroke?.kind === 'frame' && stroke.hasMoved) bench.select(stroke.before)
      stroke = hand = null
    },
    preview(next) {
      typed = stroke ? null : next
    },
    type(field, value, stays) {
      typed = null
      const change = stroke?.kind === 'move' && hand && field === 'shift' ? typedMovement(stroke, hand, value) : changeNow()
      if (change && field === 'shift') {
        stroke = null
        if (change.problem) return change.problem
        keep(bench, change)
        return null
      }
      // While something moves, the figure is for the place where the hand brought it.
      const element = change?.elements.find(({ id }) => id === only()?.id) ?? only()
      if (!element) return null
      const next = typedOn(bench.scene(), element, { field, value, stays })
      if (typeof next === 'string') return next
      stroke = null
      bench.put(change?.label ?? `${field.startsWith('radius') ? 'Courber' : 'Modifier'} ${theElement(element)}`, next)
      return null
    },
    finish() {
      bench.select([])
    },
    back() {
      const had = stroke !== null || bench.selected().length > 0
      if (stroke) this.abandon()
      else bench.select([])
      return had
    },
    changed() {
      // What was being moved may be gone, or somewhere else.
      stroke = typed = null
    },
  }
}

/** The change with the hand at a typed distance, in the direction where it is. */
function typedMovement({ press, to }: Extract<Stroke, { kind: 'move' }>, hand: Touch, value: number): Change | null {
  const at = (part: number) => to({ ...hand, isFree: true, at: plus(press.at, times(minus(hand.at, press.at), part)) })
  const reached = at(1).entries.find(({ field }) => field === 'shift')?.value
  return reached ? at(value / reached) : null
}

function keep(bench: Bench, { label, elements, sections }: Change): void {
  const { project } = bench.scene()
  const commands: Command[] = [...commandsFor(project, elements), ...sections.flatMap((line: SectionLine) => sectionCommands(project, line))]
  bench.run(label, commands)
}

/** The points of a shape are taken before the middles of its sides, and before what bends them. */
function handleAt(handles: readonly Handle[], { at, reach }: Touch): Handle | undefined {
  const near = (wanted: boolean) => nearest(handles.filter(({ shape }) => (shape === 'point' || shape === 'turn') === wanted), reach, (handle) => gap(handle.at, at))
  return near(true) ?? near(false)
}

function nameOf(grab: Grab): string {
  if ('ring' in grab) return `${grab.kind}-${grab.ring}-${grab.index}`
  return grab.kind === 'corner' ? `corner-${grab.at.join('-')}` : grab.kind === 'bend' ? `bend-${grab.index}` : grab.kind
}

/** What a touch selects. With the key that adds, it joins the others, or leaves them when it was there. */
export function chosenAt(scene: Scene, selected: readonly Id[], touch: Touch): readonly Id[] {
  const id = under(scene, touch)[0]?.id
  if (!touch.isStraight) return id === undefined ? [] : [id]
  if (id === undefined) return selected
  return selected.includes(id) ? selected.filter((one) => one !== id) : [...selected, id]
}

/** Touching again what is selected takes what lies under it, then starts again from the top. */
export function nextUnder(scene: Scene, selected: readonly Id[], touch: Touch): readonly Id[] {
  const [id, ...others] = selected
  if (id === undefined || others.length > 0) return selected
  const pile = under(scene, touch)
  const at = pile.findIndex((one) => one.id === id)
  const layer = pile.filter((one) => one.isGround === pile[at]?.isGround)
  return at < 0 ? selected : [layer[(layer.indexOf(pile[at]!) + 1) % layer.length]!.id]
}

const frameOf = ([ax, ay]: Point, [bx, by]: Point): Point[] => [[ax, ay], [bx, ay], [bx, by], [ax, by]]

/** Everything that lies whole in a frame. Openings come with their wall. */
function within({ placed }: Scene, a: Point, b: Point): Id[] {
  const [minX, maxX, minY, maxY] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]
  return placed.flatMap(({ id, type, box }) => (type !== 'opening' && box.minX >= minX && box.maxX <= maxX && box.minY >= minY && box.maxY <= maxY ? [id] : []))
}

function hintFor(element: Element | undefined, selected: readonly Id[]): string {
  if (selected.length === 0) return 'Touchez un élément pour le choisir, ou tracez un cadre autour de plusieurs.'
  if (!element) return 'Tirez pour déplacer.'
  if ('holes' in element && element.holes!.length > 0) return `Tirez pour déplacer, tirez un point, ou ${holeWords(element.type).choose}.`
  switch (element.type) {
    case 'wall': return 'Tirez le mur de côté, un angle ou la poignée ronde pour le courber, ou tapez une longueur.'
    case 'railing': case 'limit': return "Tirez pour déplacer, tirez un point, ou tirez le milieu d'un côté pour le courber."
    case 'opening': return 'Faites glisser le long du mur ou vers un autre mur, ou tapez une distance.'
    case 'item': return "Tirez pour déplacer, et tirez la poignée ronde pour tourner."
    case 'room': return 'Tirez pour déplacer le nom de la pièce.'
    default: return 'Tirez pour déplacer, ou tirez un point.'
  }
}
