import { centimetres } from '../../core/french'
import type { Command, Element, Id, Point } from '../../core/types'
import { missesOf } from '../../plan/misses'
import { commandsFor } from '../change'
import { ghostsOf, axis, measure } from '../ghost'
import { NEW_STROKE, SHORTEST_WALL } from '../limits'
import { isInsideLeft, piecesOf, turnedRound, wallFrom } from '../new-walls'
import { cleaned, from as going, gap, ofAngle, towards } from '../plane'
import { snap, snapMarks, type Snap } from '../snap'
import type { MakeTool, View } from '../tool'
import { lineEntries } from '../trace'
import type { Overlay, Touch } from '../types'

/** One stretch of the line that is drawn, with the walls that it made: several when it crosses others. */
interface Part {
  ids: Id[]
  from: Point
  to: Point
}

interface Chain {
  start: Point
  /** Those taken back stay at the end of the list until another point is given, because they can be done again. */
  parts: Part[]
  /** How many parts are there now. */
  count: number
  /** Each wall was drawn in one stroke. */
  isStroked: boolean
}

const TOO_SHORT = `Un mur fait au moins ${SHORTEST_WALL * 100} cm.`
const NO_CHOICE = "Choisissez d'abord la composition du mur."

export const wallTool: MakeTool = (bench) => {
  let chain: Chain | null = null
  let hand: Touch | null = null
  let press: Touch | null = null
  /** An angle that was typed holds until the point is given. */
  let angle: number | null = null
  /** Where the line that was just finished leaves something open. */
  let missed: Overlay[] = []

  const parts = () => chain?.parts.slice(0, chain.count) ?? []
  const last = (): Point | null => chain && (parts().at(-1)?.to ?? chain.start)

  function forget() {
    chain = hand = press = angle = null
  }

  /** The line ends here. A corner that it does not quite reach is said at once, and shown. */
  function end() {
    const own = new Set(parts().flatMap(({ ids }) => ids))
    const misses = missesOf(bench.scene().joined()).filter(({ walls }) => walls.some((id) => own.has(id)))
    forget()
    if (misses.length === 0) return
    missed = misses.map(({ at }) => ({ kind: 'fault', at }))
    bench.refuse(`Le tracé ne se ferme pas exactement : ${misses.map(({ isOpen, by }) => `${isOpen ? 'il reste' : "l'écart est de"} ${by.map(centimetres).join(' et ')}`).join(', ')}.`)
  }

  /** The place where a wall begins that is drawn in one stroke, once the hand has gone far enough. */
  function strokeFrom(): Point | null {
    if (!press || !hand) return null
    const [far, from] = [gap(press.at, hand.at), last()]
    if (!from) return far > press.reach ? snap(bench.scene(), press, { isWall: true }).at : null
    const isBeside = chain!.isStroked && chain!.count > 0 && gap(press.at, from) > press.reach
    return isBeside && far > press.reach * NEW_STROKE ? snap(bench.scene(), press, { isWall: true }).at : null
  }

  /** The next wall, from the last point to the hand. */
  function next(): { from: Point; snap: Snap; isNew: boolean } | null {
    if (!hand) return null
    const stroke = strokeFrom()
    const from = stroke ?? last()
    if (!from) return null
    const first = !stroke && parts().length > 1 ? chain!.start : undefined
    return { from, isNew: stroke !== null, snap: snap(bench.scene(), hand, { isWall: true, from, first, own: [from], direction: angle === null ? undefined : ofAngle(angle) }) }
  }

  function make(from: Point, to: Point, isNew: boolean, isClosed: boolean, idOf: (i: number) => Id): { elements: Element[]; part: Part } | { problem: string } {
    const [scene, choice] = [bench.scene(), bench.choices().wall]
    if (!choice) return { problem: NO_CHOICE }
    if (gap(from, to) < SHORTEST_WALL) return { problem: TOO_SHORT }
    const pieces = piecesOf(scene, choice, from, to)
    if (pieces.length === 0) return { problem: 'Un mur est déjà à cet endroit.' }
    const before = isNew ? [] : parts()
    const own = new Set(before.flatMap(({ ids }) => ids))
    const insideLeft = isInsideLeft(scene, [before[0]?.from ?? from, ...before.map((part) => part.to), to], isClosed, own)
    const walls = pieces.map((piece, i) => wallFrom(choice, idOf(i), scene.storey, piece, insideLeft))
    const end = pieces.at(-1)![1]
    return {
      elements: [...walls, ...(choice.external ? turnedRound(scene, before, insideLeft) : [])],
      // Along a wall that is already there, the line goes on to the point that was asked.
      part: { ids: walls.map(({ id }) => id), from: pieces[0]![0], to: gap(end, to) < SHORTEST_WALL ? end : to },
    }
  }

  function add(from: Point, to: Point, isNew: boolean, isClosed: boolean): string | null {
    const made = make(from, to, isNew, isClosed, () => bench.id('wall'))
    if ('problem' in made) return made.problem
    if (!bench.put('Tracer un mur', made.elements)) return null
    const { part } = made
    if (isClosed) forget()
    else {
      const before = isNew ? [] : parts()
      chain = { start: before[0]?.from ?? part.from, parts: [...before, part], count: before.length + 1, isStroked: isNew || (before.length > 0 && chain!.isStroked) }
    }
    return null
  }

  /** The last wall with another end. */
  function moveEnd(to: (start: Point, end: Point) => Point): string | null {
    const id = parts().at(-1)?.ids.at(-1)
    const wall = id === undefined ? undefined : bench.scene().walls.get(id)?.wall
    if (!wall) return null
    const end = parts().at(-1)!.to
    const { points } = wall.path
    const isLast = gap(points.at(-1)!, end) < gap(points[0]!, end)
    const start = isLast ? points[0]! : points.at(-1)!
    const next = cleaned(to(start, end))
    if (gap(start, next) < SHORTEST_WALL) return TOO_SHORT
    bench.put('Longueur du mur', [{ ...wall, path: { points: isLast ? [start, next] : [next, start] } }])
    return null
  }

  function view(): View {
    const isDrawing = chain !== null
    if (!bench.choices().wall) return { isDrawing, overlay: [], entries: [], hint: NO_CHOICE }
    const drawn = next()
    if (drawn && gap(drawn.from, drawn.snap.at) > 0) {
      const { from, snap: { at, to } } = drawn
      const made = make(from, at, drawn.isNew, to === 'close', (i) => `new-${i}`)
      const isRefused = 'problem' in made
      const overlay: Overlay[] = [
        ...(isRefused ? [] : ghostsOf(bench.scene(), made.elements)),
        axis(from, at), measure(from, at, 'length'), ...snapMarks(drawn.snap),
      ]
      const hint = to === 'close' ? 'Relâchez pour fermer le tracé.' : 'Touchez le point suivant. Touchez deux fois le dernier point pour finir.'
      return { isDrawing: true, overlay, entries: lineEntries(from, at, 'Longueur du mur'), hint, refusal: isRefused && gap(from, at) >= SHORTEST_WALL ? made.problem : undefined }
    }
    if (!chain) {
      const start = hand && snap(bench.scene(), hand, { isWall: true })
      return { isDrawing, overlay: [...missed, ...(start ? snapMarks(start) : [])], entries: [], hint: "Touchez le départ du mur, ou tracez-le d'un trait." }
    }
    const part = parts().at(-1)
    const wall = part && bench.scene().walls.get(part.ids.at(-1)!)
    const at = last()!
    const start = wall && [wall.points[0]!, wall.points.at(-1)!].sort((a, b) => gap(b, at) - gap(a, at))[0]!
    return {
      isDrawing,
      overlay: [...(start ? [measure(start, at, 'length')] : []), { kind: 'snap', at, to: 'end' }],
      entries: start ? lineEntries(start, at, 'Longueur du dernier mur') : [],
      hint: start ? "Touchez le point suivant, tapez la longueur exacte, ou touchez le dernier point pour finir." : 'Touchez le point suivant.',
    }
  }

  return {
    view,
    hover(touch) {
      // Before the first wall, the direction stays, so that its length can be typed.
      if (touch || !chain || chain.count > 0) hand = touch
    },
    down(touch) {
      missed = []
      if (!bench.choices().wall) return bench.refuse(NO_CHOICE)
      hand = press = touch
    },
    move(touch) {
      if (press) hand = touch
    },
    up(touch) {
      if (!press) return
      hand = touch
      const [from, drawn] = [last(), next()]
      const isFinished = from !== null && !drawn?.isNew && gap(touch.at, from) <= touch.reach
      const start = press
      hand = press = angle = null
      if (isFinished) return end()
      if (!drawn || (!from && gap(drawn.from, drawn.snap.at) < SHORTEST_WALL)) {
        chain = { start: snap(bench.scene(), start, { isWall: true }).at, parts: [], count: 0, isStroked: false }
        return
      }
      const problem = add(drawn.from, drawn.snap.at, drawn.isNew, drawn.snap.to === 'close')
      if (problem) bench.refuse(problem)
      else if (chain && !drawn.isNew) (chain as Chain).isStroked &&= gap(start.at, drawn.from) <= start.reach
    },
    abandon() {
      hand = press = null
    },
    type(field, value) {
      const drawn = next()
      if (field === 'angle' && drawn) {
        angle = value
        return null
      }
      if (field === 'angle') return moveEnd((start, end) => going(start, ofAngle(value), gap(start, end)))
      if (value < SHORTEST_WALL) return TOO_SHORT
      if (!drawn || gap(drawn.from, drawn.snap.at) === 0) return moveEnd((start, end) => going(start, towards(start, end), value))
      const problem = add(drawn.from, cleaned(going(drawn.from, towards(drawn.from, drawn.snap.at), value)), drawn.isNew, false)
      if (!problem) hand = angle = null
      return problem
    },
    finish: end,
    back() {
      if (!chain) return false
      hand = press = angle = null
      const before = parts()
      const taken = before.pop()
      if (!taken) {
        forget()
        return true
      }
      const scene = bench.scene()
      const insideLeft = isInsideLeft(scene, [chain.start, ...before.map(({ to }) => to)], false, new Set([...before, taken].flatMap(({ ids }) => ids)))
      const commands: Command[] = [
        ...taken.ids.map((id): Command => ({ do: 'remove', from: 'elements', id })),
        ...(before.length > 0 ? commandsFor(scene.project, turnedRound(scene, before, insideLeft)) : []),
      ]
      bench.run('Retirer le dernier point', commands)
      return true
    },
    changed() {
      missed = []
      if (!chain) return
      const { walls } = bench.scene()
      const alive = chain.parts.findIndex(({ ids }) => !ids.every((id) => walls.has(id)))
      chain.count = alive < 0 ? chain.parts.length : alive
      // A typed length, or its undo, moves the ends of the walls that are there.
      for (const part of parts()) {
        const [first, final] = [walls.get(part.ids[0]!)!.points, walls.get(part.ids.at(-1)!)!.points]
        const ends = (points: Point[]) => [points[0]!, points.at(-1)!]
        part.from = ends(first).sort((a, b) => gap(a, part.from) - gap(b, part.from))[0]!
        part.to = ends(final).sort((a, b) => gap(b, part.from) - gap(a, part.from))[0]!
      }
    },
  }
}
