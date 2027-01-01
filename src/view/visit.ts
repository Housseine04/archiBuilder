import type { Id } from '../core/types'
import { contains } from '../plan/polygon'
import { EYE_HEIGHT, FIELD, VISITOR } from './constants'
import { along, axesOf, RAD, turnTo, type Spot3, type View } from './frame'
import { findPath } from './path'
import type { Scene, Visitor } from './types'
import type { Floor } from './walk'

/** Times in milliseconds in which the visitor reaches two thirds of the speed asked for, or of the new height. */
const START = 110
const CLIMB = 110
const TURN = 160
const GLIDE = 120
const LOOK = 65 * RAD
/** Without coming nearer for this long, in milliseconds, the visitor looks for another way, a few times. */
const STUCK = 500
const TRIES = 3
/** A storey counts from a little below its floor, so that the name changes on the last steps. */
const ARRIVING = 0.5
/** Nobody stands between two floors that are nearer than this: they lie side by side. */
const TALL = EYE_HEIGHT + VISITOR.head

const KEYS: Record<string, readonly [forward: number, sideways: number, turn: number]> = {
  KeyW: [1, 0, 0], KeyS: [-1, 0, 0], KeyA: [0, -1, 0], KeyD: [0, 1, 0],
  z: [1, 0, 0], w: [1, 0, 0], s: [-1, 0, 0], q: [0, -1, 0], a: [0, -1, 0], d: [0, 1, 0],
  ArrowUp: [1, 0, 0], ArrowDown: [-1, 0, 0], ArrowLeft: [0, 0, 1], ArrowRight: [0, 0, -1],
}

type Pair = readonly [number, number]

/** Someone who walks in the building at the height of the eyes. */
export function createVisit(floor: Floor, changed: () => void) {
  let at: Spot3 = [0, 0, 0]
  /** Follows the floor smoothly, so that a stair is not felt as separate jumps. */
  let height = 0
  let yaw = 0
  let pitch = 0
  let speed: Pair = [0, 0]
  let pad: Pair = [0, 0]
  let spin: Pair = [0, 0]
  let way: Spot3[] = []
  let progress = { gap: Infinity, since: 0, tries: 0 }
  let before = 0
  const keys = new Set<string>()

  const asked = () => {
    let [forward, sideways, turn] = [pad[0], pad[1], 0]
    for (const key of keys) {
      const [f, s, t] = KEYS[key]!
      forward += f
      sideways += s
      turn += t
    }
    const size = Math.max(1, Math.hypot(forward, sideways))
    return { forward: forward / size, sideways: sideways / size, turn }
  }

  /** Two names for one key, such as Z on a French keyboard, count once. */
  const keyOf = (event: KeyboardEvent) => (event.code in KEYS ? event.code : event.key.toLowerCase() in KEYS ? event.key.toLowerCase() : event.key in KEYS ? event.key : null)

  return {
    get at() { return at },
    /** In degrees from +x. */
    get heading() { return ((yaw / RAD) % 360 + 360) % 360 },
    get walking() { return way.length > 0 },

    view(): View {
      const eye: Spot3 = [at[0], at[1], height + EYE_HEIGHT]
      return { target: along(eye, axesOf({ yaw, pitch }).forward, 1), yaw, pitch, distance: 1, field: FIELD.visit }
    },

    start(place: Spot3, heading: number | undefined) {
      at = floor.nearestPlace(place) ?? place
      height = at[2]
      yaw = heading === undefined ? floor.longestView(at) : heading * RAD
      pitch = 0
      this.rest()
    },

    rest() {
      way = []
      speed = [0, 0]
      spin = [0, 0]
    },

    look(dx: number, dy: number) {
      yaw += dx
      pitch = Math.max(-LOOK, Math.min(LOOK, pitch + dy))
      changed()
    },
    letGo(turn: Pair) {
      spin = turn
      changed()
    },

    walk(forward: number, sideways: number) {
      pad = [forward, sideways]
      if (forward || sideways) way = []
      changed()
    },

    /** Goes there on foot. */
    goTo(end: Spot3) {
      way = findPath(floor, at, floor.lastPlace(at, end)).slice(1)
      progress = { gap: Infinity, since: before, tries: 0 }
      changed()
    },

    key(event: KeyboardEvent, down: boolean): boolean {
      const key = keyOf(event)
      if (key === null || (down && (event.ctrlKey || event.metaKey || event.altKey))) return false
      if (down) {
        keys.add(key)
        way = []
      } else keys.delete(key)
      changed()
      return true
    },
    releaseKeys: () => keys.clear(),

    /** Returns true while something moves. */
    step(now: number): boolean {
      const time = Math.min(250, now - before)
      before = now
      const { forward, sideways, turn } = asked()
      const follow = 1 - Math.exp(-time / START)
      let goal: Pair = [forward * VISITOR.speed, sideways * VISITOR.speed]
      yaw += turn * VISITOR.turn * RAD * (time / 1000)

      const next = way[0]
      const goingTo = way.at(-1)
      if (next && goingTo) {
        const [dx, dy] = [next[0] - at[0], next[1] - at[1]]
        const gap = Math.hypot(dx, dy)
        const last = way.length === 1
        if (gap < progress.gap - 0.02) progress = { ...progress, gap, since: now }
        if (gap < 0.04) {
          way.shift()
          progress = { ...progress, gap: Infinity, since: now }
        } else if (now - progress.since > STUCK) {
          way = progress.tries < TRIES ? findPath(floor, at, goingTo).slice(1) : []
          progress = { gap: Infinity, since: now, tries: progress.tries + 1 }
        } else {
          const direction = Math.atan2(dy, dx)
          yaw += (turnTo(yaw, direction) - yaw) * (1 - Math.exp(-time / TURN))
          pitch *= Math.exp(-time / 600)
          // Slower at the end and in a turn, so that the view has time to follow.
          const pace = VISITOR.speed * (last ? Math.min(1, gap / 0.5 + 0.15) : 1) * Math.max(0.25, Math.cos(turnTo(yaw, direction) - yaw))
          const ahead = direction - yaw
          goal = [Math.cos(ahead) * pace, -Math.sin(ahead) * pace]
          // Only the pace builds up: drifting out of a bend would lead off the way.
          const reached = Math.hypot(...speed) / (pace || 1)
          speed = [goal[0] * reached, goal[1] * reached]
        }
      }

      speed = [speed[0] + (goal[0] - speed[0]) * follow, speed[1] + (goal[1] - speed[1]) * follow]
      if (goal[0] === 0 && goal[1] === 0 && Math.hypot(...speed) < 0.02) speed = [0, 0]
      if (speed[0] !== 0 || speed[1] !== 0) {
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
        const seconds = time / 1000
        let [dx, dy] = [(c * speed[0] + s * speed[1]) * seconds, (s * speed[0] - c * speed[1]) * seconds]
        const target = way[0]
        if (target) {
          const limit = Math.hypot(target[0] - at[0], target[1] - at[1]) / (Math.hypot(dx, dy) || 1)
          if (limit < 1) [dx, dy] = [dx * limit, dy * limit]
        }
        at = floor.walk(at, dx, dy)
      }

      const climb = at[2] - height
      height = Math.abs(climb) < 0.001 ? at[2] : height + climb * (1 - Math.exp(-time / CLIMB))
      const spinning = Math.hypot(...spin) > 1e-5
      if (spinning) {
        const slower = Math.exp(-time / GLIDE)
        yaw += spin[0] * GLIDE * (1 - slower)
        pitch = Math.max(-LOOK, Math.min(LOOK, pitch + spin[1] * GLIDE * (1 - slower)))
        spin = [spin[0] * slower, spin[1] * slower]
      }
      return spinning || turn !== 0 || way.length > 0 || height !== at[2] || speed[0] !== 0 || speed[1] !== 0 || forward !== 0 || sideways !== 0
    },
  }
}

/** The storey and the room of a place, from the boundaries of the rooms. */
export function whereIs(scene: Scene, at: Spot3): { storey: Id | null; room: Id | null } {
  const below = scene.storeys.filter(({ elevation }) => elevation !== null && elevation <= at[2] + ARRIVING).sort((a, b) => b.elevation! - a.elevation!)
  const beside = below.filter(({ elevation }) => elevation! > at[2] - TALL)
  const roomOn = (storey: Scene['storeys'][number]) => scene.rooms.find(
    (each) => each.storey === storey.id && each.boundary !== null && contains({ outer: [...each.boundary], holes: [] }, [at[0], at[1]]),
  )
  const storey = beside.find(roomOn) ?? below[0]
  return { storey: storey?.id ?? null, room: (storey && roomOn(storey)?.id) ?? null }
}
