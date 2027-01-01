import { CLEARANCE, LOWEST, VIEW_TIME } from './constants'
import { along, axesOf, between, dot, eyeOf, RAD, STEEPEST, turnTo, type Spot3, type View } from './frame'

export type Spot2 = readonly [x: number, y: number]

/** What the camera has to know about the world. Screen positions are in CSS pixels from the top left corner. */
export interface Around {
  size(): { width: number; height: number }
  centre(): Spot3
  /** Half the diagonal of the building. */
  reach(): number
  /** The same for all that has to fit in the picture, such as the land that the architect drew. */
  whole(): number
  /** The height of the land at a place. The camera stays over it, also where something is dug. */
  land(x: number, y: number): number
  /** The lowest thing that the camera can turn around. */
  lowest(): number
  /** The surface seen at a place on the screen. */
  under(at: Spot2): Spot3 | null
  /** How far one can go from a point before a surface seen from its outside. */
  open(from: Spot3, direction: Spot3, far: number): number
  calm(): boolean
  /** The height of the ground at a place. */
  ground(x: number, y: number): number
  /** Whether there is more to see than the building. */
  isWide(): boolean
}

/** Time in milliseconds after which a movement that was let go has lost two thirds of its speed. */
const GLIDE = 170
const ZOOM_EASE = 55
/** The building always fills at least this part of the height of the picture. */
const SMALLEST = 0.16
/** With its surroundings, one goes farther away. */
const SMALLEST_IN_PLACE = 0.05
const HIGHEST = 55 * RAD

/** The camera outside: it turns around a point, slides, and comes nearer to what is under the fingers. */
export function createOrbit(around: Around, moved: () => void) {
  let view: View = { target: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.5, distance: 40, field: 30 }
  let flight: { from: View; to: View; since: number; time: number; isOutside: boolean } | null = null
  let glide: { turn: Spot2; slide: Spot2 } | null = null
  let zoom: { at: Spot2; anchor: Spot3; left: number } | null = null
  let held: { view: View; anchor: Spot3 } | null = null
  let before = 0

  /** The direction of a place on the screen, one unit deep. */
  function ray({ yaw, pitch, field }: View, [x, y]: Spot2): Spot3 {
    const { width, height } = around.size()
    const tall = Math.tan((field / 2) * RAD)
    const { forward, right, up } = axesOf({ yaw, pitch })
    return along(along(forward, right, ((2 * x) / width - 1) * tall * (width / height)), up, (1 - (2 * y) / height) * tall)
  }

  /** The same view, raised when its eye would be too near to the land or under it. */
  function overLand(wanted: View): View {
    const eye = eyeOf(wanted)
    const low = LOWEST + around.land(eye[0], eye[1]) - eye[2]
    return low > 0 ? { ...wanted, target: [wanted.target[0], wanted.target[1], wanted.target[2] + low] } : wanted
  }

  /** Keeps the building in sight and the camera above the ground. */
  function within(wanted: View): View {
    const centre = around.centre()
    const reach = around.reach()
<<<<<<< ours
    const distance = Math.min(wanted.distance, around.whole() / (SMALLEST * Math.tan((wanted.field / 2) * RAD)))
=======
    const distance = Math.min(wanted.distance, reach / ((around.isWide() ? SMALLEST_IN_PLACE : SMALLEST) * Math.tan((wanted.field / 2) * RAD)))
>>>>>>> theirs
    const from: Spot3 = [wanted.target[0] - centre[0], wanted.target[1] - centre[1], 0]
    const gap = Math.hypot(from[0], from[1])
    const far = around.whole() * 1.2
    const flat = along([centre[0], centre[1], 0], from, gap > far ? far / gap : 1)
    const z = Math.min(Math.max(wanted.target[2], around.lowest()), centre[2] + reach * 1.2)
    const pitch = Math.min(Math.max(wanted.pitch, -STEEPEST), HIGHEST)
<<<<<<< ours
    return overLand({ ...wanted, distance, pitch, target: [flat[0], flat[1], z] })
=======
    const eye = eyeOf({ ...wanted, distance, pitch, target: [flat[0], flat[1], z] })
    const low = LOWEST + around.ground(eye[0], eye[1]) - eye[2]
    return { ...wanted, distance, pitch, target: [flat[0], flat[1], low > 0 ? z + low : z] }
>>>>>>> theirs
  }

  /** Moves the camera unless a surface is in the way. */
  function tryView(wanted: View): boolean {
    const next = within(wanted)
    const [from, to] = [eyeOf(view), eyeOf(next)]
    const way: Spot3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
    const far = Math.hypot(...way)
    if (far > 1e-6 && around.open(from, along([0, 0, 0], way, 1 / far), far + CLEARANCE) < far + CLEARANCE) return false
    view = next
    return true
  }

  function turn([dx, dy]: Spot2) {
    const by = Math.PI / around.size().height
    const eye = eyeOf(view)
<<<<<<< ours
    const lowest = Math.asin(Math.max(-1, Math.min(1, (view.target[2] - LOWEST - around.land(eye[0], eye[1])) / view.distance)))
=======
    const lowest = Math.asin(Math.max(-1, Math.min(1, (view.target[2] - LOWEST - around.ground(eye[0], eye[1])) / view.distance)))
>>>>>>> theirs
    const pitch = Math.min(Math.max(view.pitch - dy * by, -STEEPEST), Math.max(lowest, view.pitch))
    const yaw = view.yaw - dx * by
    return tryView({ ...view, yaw, pitch }) || tryView({ ...view, yaw }) || tryView({ ...view, pitch })
  }

  /** The view in which the anchor is under `at` and `scale` times larger. */
  function carried(from: View, anchor: Spot3, at: Spot2, scale: number): View {
    const eye = along(anchor, [eyeOf(from)[0] - anchor[0], eyeOf(from)[1] - anchor[1], eyeOf(from)[2] - anchor[2]], 1 / scale)
    const { forward } = axesOf(from)
    const depth = dot([anchor[0] - eye[0], anchor[1] - eye[1], anchor[2] - eye[2]], forward)
    const distance = from.distance / scale
    return { ...from, distance, target: along(along(anchor, ray(from, at), -depth), forward, distance) }
  }

  const anchorAt = (at: Spot2): Spot3 => around.under(at) ?? along(eyeOf(view), ray(view, at), view.distance)

  /** Turns around what is in the middle of the screen, at its own depth. */
  function aim() {
    const { width, height } = around.size()
    const eye = eyeOf(view)
    const { forward } = axesOf(view)
    const centre = around.centre()
    const away = Math.hypot(eye[0] - centre[0], eye[1] - centre[1], eye[2] - centre[2])
    const seen = around.under([width / 2, height / 2])
    const depth =
      away > around.reach() * 1.7 ? dot([centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]], forward)
      : seen ? dot([seen[0] - eye[0], seen[1] - eye[1], seen[2] - eye[2]], forward)
      : view.distance
    if (depth > 0.5) view = { ...view, distance: depth, target: along(eye, forward, depth) }
  }

  return {
    get view() { return view },
    get flying() { return flight !== null },
<<<<<<< ours
    overLand,
=======
    /** The same view, higher when the ground hides it. */
    above: within,
>>>>>>> theirs
    ray: (at: Spot2) => ray(view, at),

    go(to: View, instant: boolean, time = VIEW_TIME) {
      glide = zoom = held = null
      if (instant || around.calm()) {
        flight = null
        view = to
      } else flight = { from: view, to, since: performance.now(), time, isOutside: [view, to].every((end) => overLand(end) === end) }
      moved()
    },

    /** Where the last movement asked for ends. */
    get goal() { return flight?.to ?? view },

    stop() {
      flight = glide = zoom = held = null
    },

    /** One finger or the main button. */
    beginTurn: aim,
    turn(by: Spot2) {
      turn(by)
      moved()
    },

    /** Two fingers, or the other button: what is held stays under the fingers. */
    hold(at: Spot2) {
      held = { view, anchor: anchorAt(at) }
    },
    carry(at: Spot2, scale: number) {
      if (!held) return
      const wanted = carried(held.view, held.anchor, at, scale)
      // Against a wall the camera still slides, without coming nearer.
      if (!tryView(wanted)) tryView(carried(view, anchorAt(at), at, 1))
      moved()
    },
    letGo(turnSpeed: Spot2, slideSpeed: Spot2) {
      held = null
      if (!around.calm()) glide = { turn: turnSpeed, slide: slideSpeed }
      moved()
    },

    wheel(at: Spot2, factor: number) {
      flight = glide = null
      if (!zoom || Math.hypot(at[0] - zoom.at[0], at[1] - zoom.at[1]) > 4) zoom = { at, anchor: anchorAt(at), left: 0 }
      zoom.left += Math.log(factor)
      moved()
    },

    /** Brings a point to the middle, nearer when it was far. */
    centreOn(point: Spot3) {
      const nearest = around.reach() * 0.9
      const distance = Math.min(view.distance, Math.max(nearest, view.distance * 0.45))
      this.go(within({ ...view, target: point, distance }), false, VIEW_TIME * 0.6)
    },

    /** Returns true while the camera moves by itself. */
    step(now: number): boolean {
      const time = Math.min(50, now - before)
      before = now
      if (flight) {
        const t = Math.min(1, (now - flight.since) / flight.time)
        const next = between(flight.from, flight.to, Math.max(0, t))
        view = t === 1 ? { ...flight.to, yaw: turnTo(0, flight.to.yaw) } : flight.isOutside ? overLand(next) : next
        if (t === 1) flight = null
        return true
      }
      if (zoom) {
        const part = Math.abs(zoom.left) < 0.002 ? zoom.left : zoom.left * (1 - Math.exp(-time / ZOOM_EASE))
        zoom.left -= part
        if (!tryView(carried(view, zoom.anchor, zoom.at, Math.exp(part))) || zoom.left === 0) zoom = null
        return true
      }
      if (glide) {
        const slower = Math.exp(-time / GLIDE)
        const way = (speed: Spot2): Spot2 => [speed[0] * GLIDE * (1 - slower), speed[1] * GLIDE * (1 - slower)]
        const fast = (speed: Spot2) => Math.hypot(...speed) > 0.01
        if (fast(glide.turn)) turn(way(glide.turn))
        if (fast(glide.slide)) {
          const { width, height } = around.size()
          const [x, y] = way(glide.slide)
          const middle = along(eyeOf(view), axesOf(view).forward, view.distance)
          tryView(carried(view, middle, [width / 2 + x, height / 2 + y], 1))
        }
        glide = { turn: [glide.turn[0] * slower, glide.turn[1] * slower], slide: [glide.slide[0] * slower, glide.slide[1] * slower] }
        if (!fast(glide.turn) && !fast(glide.slide)) glide = null
        return true
      }
      return false
    },
  }
}
