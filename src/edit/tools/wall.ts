import { distance } from '../../core/french'
import type { Command, Element, Id, Point, Wall } from '../../core/types'
import { missesOf } from '../../plan/misses'
import { arcEntries, headingsOf, middleOfArc, pointsOf, pulled, pullHint, typed, type Pulled, type Stretch } from '../arc'
import { commandsFor } from '../change'
import { ghostsOf, axis, measure } from '../ghost'
import { NEW_STROKE, SHORTEST_WALL, STILL } from '../limits'
import { isInsideLeft, leaving, piecesOf, turnedRound, wallFrom } from '../new-walls'
import { turnedWall } from '../openings'
import { cleaned, from as going, gap, ofAngle, times, towards } from '../plane'
import type { Scene } from '../scene'
import { endAfter, stretchSeen } from '../seen'
import { snap, snapMarks, type Snap } from '../snap'
import type { MakeTool, View } from '../tool'
import { lineEntries } from '../trace'
import type { Overlay, Touch } from '../types'

/** One stretch of the line that is drawn, with the walls that it made: several when it crosses others. */
interface Part extends Stretch {
  ids: Id[]
  /** The walls that stood for it with each of its curves, those of now included: an undo brings them back. */
  forms: Id[][]
}

interface Chain {
  start: Point
  /** Those taken back stay at the end of the list until another point is given, because they can be done again. */
  parts: Part[]
  /** How many parts are there now. */
  count: number
  /** Each wall was drawn in one stroke. */
  isStroked: boolean
  /** Nothing goes on from it any more, but its last wall can still be curved. */
  isClosed: boolean
}

const TOO_SHORT = `Un mur fait au moins ${SHORTEST_WALL * 100} cm.`
const NO_CHOICE = "Choisissez d'abord la composition du mur."
/** Where the line goes, and so where its lengths are measured. */
const MEASURED = { left: 'Longueur sur la face gauche', centre: 'Longueur au milieu du mur', right: 'Longueur sur la face droite' }
const BENT = 'Courber le mur'
const BEND = 'Tirez le milieu du mur pour le courber.'

const handleOn = (stretch: Stretch): Overlay => ({ kind: 'handle', at: middleOfArc(stretch), id: 'bend', shape: 'point' })

/** The storey as if some of its walls were not there. */
const without = (scene: Scene, ids: readonly Id[]): Scene => ({ ...scene, walls: new Map([...scene.walls].filter(([id]) => !ids.includes(id))) })

export const wallTool: MakeTool = (bench) => {
  let chain: Chain | null = null
  let hand: Touch | null = null
  let press: Touch | null = null
  /** The hand holds the middle of the last part. */
  let isPulling = false
  /** An angle that was typed holds until the point is given. */
  let angle: number | null = null
  /** Where the line that was just finished leaves something open. */
  let missed: Overlay[] = []

  const parts = () => chain?.parts.slice(0, chain.count) ?? []
  const last = (): Point | null => (chain && !chain.isClosed ? parts().at(-1)?.to ?? chain.start : null)

  function release() {
    hand = press = angle = null
    isPulling = false
  }

  function forget() {
    chain = null
    release()
  }

  /** Whether a touch is on the middle of the last part, and not on the point where it would finish. */
  function isOnMiddle(touch: Touch): boolean {
    const part = parts().at(-1)
    return part !== undefined && gap(touch.at, middleOfArc(part)) <= touch.reach && gap(touch.at, part.to) > touch.reach
  }

  /** The last part as the hand bends it. */
  function bending(): Pulled | null {
    const part = parts().at(-1)
    if (!isPulling || !press || !hand || !part || gap(press.at, hand.at) <= hand.reach * STILL) return null
    const comes = leaving(bench.scene(), part.from, part.ids).map((way) => times(way, -1))
    return pulled(part, hand, comes, leaving(bench.scene(), part.to, part.ids))
  }

  /** The walls of a part that are there, one after the other from its start, each as if it were travelled from there. */
  function wallsOf(part: Part): (Stretch & { ids: Id[]; wall: Wall })[] {
    let at = part.from
    return part.ids.flatMap((id) => {
      const wall = bench.scene().walls.get(id)?.wall
      if (!wall) return []
      const { points, bulges } = wall.path
      const [start, end, bulge] = [points[0]!, points.at(-1)!, bulges?.[0] ?? 0]
      const isForwards = gap(start, at) <= gap(end, at)
      const stretch = isForwards ? { from: start, to: end, bulge } : { from: end, to: start, bulge: -bulge }
      at = stretch.to
      return [{ ...stretch, ids: [id], wall: isForwards ? wall : turnedWall(wall) }]
    })
  }

  /** The line ends here. A corner that it does not quite reach is said at once, and shown. */
  function end() {
    const own = new Set(parts().flatMap(({ ids }) => ids))
    const misses = missesOf(bench.scene().joined()).filter(({ walls }) => walls.some((id) => own.has(id)))
    forget()
    if (misses.length === 0) return
    missed = misses.map(({ at }) => ({ kind: 'fault', at }))
    bench.refuse(`Le tracé ne se ferme pas exactement : ${misses.map(({ isOpen, by }) => `${isOpen ? 'il reste' : "l'écart est de"} ${by.map(distance).join(' et ')}`).join(', ')}.`)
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
    if (!hand || isPulling || (!press && isOnMiddle(hand))) return null
    const stroke = strokeFrom()
    const from = stroke ?? last()
    if (!from) return null
    const first = !stroke && parts().length > 1 ? chain!.start : undefined
    const before = stroke ? undefined : parts().at(-1)
    return {
      from, isNew: stroke !== null,
      snap: snap(bench.scene(), hand, {
        isWall: true, from, first, own: [from], direction: angle === null ? undefined : ofAngle(angle),
        // After a curve, the line goes on straight.
        ...(before?.bulge && { tracks: [{ at: from, direction: headingsOf(before)[1] }] }),
      }),
    }
  }

  /** `old` is the part that this one replaces. */
  function make(stretch: Stretch, before: readonly Part[], isClosed: boolean, idOf: (i: number) => Id, old?: Part): { elements: Element[]; part: Part } | { problem: string } {
    const [all, choice] = [bench.scene(), bench.choices().wall]
    if (!choice) return { problem: NO_CHOICE }
    if (gap(stretch.from, stretch.to) < SHORTEST_WALL) return { problem: TOO_SHORT }
    const scene = without(all, old?.ids ?? [])
    const was = old && wallsOf(old).map(({ wall }) => wall)
    const like = was?.[0] ?? { type: 'wall' as const, storey: all.storey, ...choice }
    const pieces = piecesOf(scene, like, stretch)
    if (pieces.length === 0) return { problem: 'Un mur est déjà à cet endroit.' }
    const own = new Set([...before, ...(old ? [old] : [])].flatMap(({ ids }) => ids))
    const line = [before[0]?.from ?? stretch.from, ...[...before, stretch].flatMap((part) => pointsOf(part).slice(1))]
    const insideLeft = isInsideLeft(all, line, isClosed, own)
    const isKept = was?.length === pieces.length
    const walls = pieces.map((piece, i) => wallFrom(isKept ? was[i]! : like, isKept ? was[i]!.id : idOf(i), piece, insideLeft))
    const ids = walls.map(({ id }) => id)
    const end = pieces.at(-1)!.to
    return {
      elements: [...walls, ...(like.external ? turnedRound(all, before.flatMap(wallsOf), insideLeft) : [])],
      // Along a wall that is already there, the line goes on to the point that was asked.
      part: { ids, forms: [...(old?.forms ?? []), ids], from: pieces[0]!.from, to: gap(end, stretch.to) < SHORTEST_WALL ? end : stretch.to, bulge: stretch.bulge },
    }
  }

  function add(from: Point, to: Point, isNew: boolean, isClosed: boolean): string | null {
    const before = isNew ? [] : parts()
    const made = make({ from, to, bulge: 0 }, before, isClosed, () => bench.id('wall'))
    if ('problem' in made) return made.problem
    if (!bench.put('Tracer un mur', made.elements)) return null
    chain = {
      start: before[0]?.from ?? made.part.from, parts: [...before, made.part], count: before.length + 1, isClosed,
      isStroked: isNew || (before.length > 0 && chain!.isStroked),
    }
    return null
  }

  /** The last part along another line: with another curve, or with another length of it. */
  function reshape(stretch: Stretch, label: string): string | null {
    const [was, before, old] = [chain!, parts().slice(0, -1), parts().at(-1)!]
    const made = make(stretch, before, was.isClosed, () => bench.id('wall'), old)
    if ('problem' in made) return made.problem
    const gone = old.ids.filter((id) => !made.part.ids.includes(id)).map((id): Command => ({ do: 'remove', from: 'elements', id }))
    if (bench.run(label, [...gone, ...commandsFor(bench.scene().project, made.elements)])) chain = { ...was, parts: [...before, made.part], count: before.length + 1 }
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
    const isDrawing = chain !== null && !chain.isClosed
    const choice = bench.choices().wall
    if (!choice) return { isDrawing, overlay: [], entries: [], hint: NO_CHOICE }
    const label = MEASURED[choice.line]
    const part = parts().at(-1)
    const bent = bending()
    if (bent && part) {
      const { stretch, hold } = bent
      const made = make(stretch, parts().slice(0, -1), chain!.isClosed, (i) => `new-${i}`, part)
      const isRefused = 'problem' in made
      return {
        isDrawing: true,
        overlay: [...(isRefused ? [] : ghostsOf(without(bench.scene(), part.ids), made.elements)), axis(...pointsOf(stretch)), handleOn(stretch)],
        entries: stretch.bulge === 0 ? lineEntries(stretch.from, stretch.to, label) : arcEntries(stretch, !chain!.isClosed),
        hint: pullHint(hold, 'le mur'), refusal: isRefused ? made.problem : undefined,
      }
    }
    const handles = part && (!press || isPulling) ? [handleOn(part)] : []
    const drawn = next()
    if (drawn && gap(drawn.from, drawn.snap.at) > 0) {
      const { from, snap: { at, to } } = drawn
      const made = make({ from, to: at, bulge: 0 }, drawn.isNew ? [] : parts(), to === 'close', (i) => `new-${i}`)
      const isRefused = 'problem' in made
      const seen = stretchSeen(bench.scene(), from, at)
      const overlay: Overlay[] = [
        ...(isRefused ? [] : ghostsOf(bench.scene(), made.elements)),
        axis(from, at), measure(seen.from, seen.to, 'length'), ...handles, ...snapMarks(drawn.snap),
      ]
      const hint = to === 'close' ? 'Relâchez pour fermer le tracé.' : 'Touchez le point suivant. Touchez deux fois le dernier point pour finir.'
      return { isDrawing: true, overlay, entries: lineEntries(seen.from, seen.to, label), hint, refusal: isRefused && gap(from, at) >= SHORTEST_WALL ? made.problem : undefined }
    }
    const isOnHandle = part !== undefined && hand !== null && isOnMiddle(hand)
    const entries = part?.bulge ? arcEntries(part, isDrawing) : []
    if (!isDrawing) {
      const start = hand && !isOnHandle && snap(bench.scene(), hand, { isWall: true })
      return {
        isDrawing, overlay: [...missed, ...handles, ...(start ? snapMarks(start) : [])], entries,
        hint: isOnHandle ? BEND : `Touchez le départ du mur, ou tracez-le d'un trait.${part ? ' Tirez le milieu du dernier mur pour le courber.' : ''}`,
      }
    }
    const wall = part && bench.scene().walls.get(part.ids.at(-1)!)
    const at = last()!
    const start = wall && [wall.points[0]!, wall.points.at(-1)!].sort((a, b) => gap(b, at) - gap(a, at))[0]!
    const seen = start && !part!.bulge ? stretchSeen(bench.scene(), start, at) : undefined
    return {
      isDrawing,
      overlay: [...(seen ? [measure(seen.from, seen.to, 'length')] : []), ...handles, { kind: 'snap', at, to: 'end' }],
      entries: seen ? lineEntries(seen.from, seen.to, label) : entries,
      hint: isOnHandle ? BEND : start ? 'Touchez le point suivant, ou le dernier point pour finir. Tirez le milieu du mur pour le courber.' : 'Touchez le point suivant.',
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
      isPulling = isOnMiddle(touch)
      if (chain?.isClosed && !isPulling) chain = null
    },
    move(touch) {
      if (press) hand = touch
    },
    up(touch) {
      if (!press) return
      hand = touch
      if (isPulling) {
        const bent = bending()
        release()
        const problem = bent && reshape(bent.stretch, BENT)
        if (problem) bench.refuse(problem)
        return
      }
      const [from, drawn] = [last(), next()]
      const isFinished = from !== null && !drawn?.isNew && gap(touch.at, from) <= touch.reach
      const start = press
      hand = press = angle = null
      if (isFinished) return end()
      if (!drawn || (!from && gap(drawn.from, drawn.snap.at) < SHORTEST_WALL)) {
        chain = { start: snap(bench.scene(), start, { isWall: true }).at, parts: [], count: 0, isStroked: false, isClosed: false }
        return
      }
      const problem = add(drawn.from, drawn.snap.at, drawn.isNew, drawn.snap.to === 'close')
      if (problem) bench.refuse(problem)
      else if (chain && !drawn.isNew) (chain as Chain).isStroked &&= gap(start.at, drawn.from) <= start.reach
    },
    abandon() {
      hand = press = null
      isPulling = false
    },
    type(field, value) {
      const part = bending()?.stretch ?? parts().at(-1)
      const drawn = next()
      if (part && !drawn && part.bulge !== 0) {
        const other = typed(part, field, value)
        if ('problem' in other) return other.problem
        release()
        return reshape(other, field === 'length' ? 'Longueur du mur' : BENT)
      }
      if (field === 'angle' && drawn) {
        angle = value
        return null
      }
      if (field === 'angle') return moveEnd((start, end) => going(start, ofAngle(value), gap(start, end)))
      if (value < SHORTEST_WALL) return TOO_SHORT
      if (!drawn || gap(drawn.from, drawn.snap.at) === 0) return moveEnd((start, end) => endAfter(bench.scene(), start, towards(start, end), value))
      const problem = add(drawn.from, endAfter(bench.scene(), drawn.from, towards(drawn.from, drawn.snap.at), value), drawn.isNew, false)
      if (!problem) hand = angle = null
      return problem
    },
    finish: end,
    back() {
      if (!chain || chain.isClosed) return false
      release()
      const before = parts()
      const taken = before.pop()
      if (!taken) {
        forget()
        return true
      }
      const scene = bench.scene()
      const insideLeft = isInsideLeft(scene, [chain.start, ...before.flatMap((part) => pointsOf(part).slice(1))], false, new Set([...before, taken].flatMap(({ ids }) => ids)))
      const commands: Command[] = [
        ...taken.ids.map((id): Command => ({ do: 'remove', from: 'elements', id })),
        ...(before.length > 0 ? commandsFor(scene.project, turnedRound(scene, before.flatMap(wallsOf), insideLeft)) : []),
      ]
      bench.run('Retirer le dernier point', commands)
      return true
    },
    changed() {
      missed = []
      if (!chain) return
      const { walls } = bench.scene()
      const isThere = (ids: readonly Id[]) => ids.every((id) => walls.has(id))
      for (const part of chain.parts) part.ids = part.forms.findLast(isThere) ?? part.ids
      const alive = chain.parts.findIndex(({ ids }) => !isThere(ids))
      if (chain.isClosed && alive >= 0) return forget()
      chain.count = alive < 0 ? chain.parts.length : alive
      // A typed length, or its undo, moves the ends of the walls that are there, and a pulled middle bends them.
      for (const part of parts()) {
        const run = wallsOf(part)
        part.from = run[0]!.from
        part.to = run.at(-1)!.to
        part.bulge = run.length === 1 ? run[0]!.bulge : Math.tan(run.reduce((turn, { bulge }) => turn + Math.atan(bulge), 0))
      }
    },
  }
}
