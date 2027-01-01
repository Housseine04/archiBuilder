/** Display choices: how long a movement lasts, and the time in which what is let go loses most of its speed. In milliseconds. */
const MOVE_TIME = 240
const GLIDE = 160
/** In pixels for one millisecond. A hand that lets go slower than the first one rests, and nothing moves slower than the second one. */
const THROWN = 0.1
const SLOWEST = 0.02

/** A plan or a sheet on the screen: its origin, in pixels from the top left corner, and its scale. */
export interface View {
  x: number
  y: number
  scale: number
}

/** At another scale, and what is under `at` stays there. */
export const scaledAt = ({ x, y, scale }: View, [ax, ay]: readonly [number, number], next: number): View =>
  ({ scale: next, x: ax - ((ax - x) * next) / scale, y: ay - ((ay - y) * next) / scale })

export interface Motion {
  /** Goes from one view to another one, or there at once for who asked for less movement. */
  goTo(from: View, goal: View, show: (view: View) => void): void
  /** Goes on with the speed of the hand that let go, in pixels for one millisecond. */
  coast(speed: readonly [number, number], slide: (dx: number, dy: number) => void): void
  stop(): void
}

/** What moves without a hand. Each movement ends the one before. */
export function createMotion(): Motion {
  let asked = 0
  const stop = () => cancelAnimationFrame(asked)
  return {
    goTo(from, goal, show) {
      stop()
      const since = performance.now()
      const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : MOVE_TIME
      const step = (now: number) => {
        const t = time === 0 ? 1 : Math.min(1, Math.max(0, (now - since) / time))
        const eased = 1 - (1 - t) ** 3
        // The place under the middle of the movement stays steady when the scale is mixed by its logarithm.
        const scale = from.scale * (goal.scale / from.scale) ** eased
        const part = goal.scale === from.scale ? eased : (scale - from.scale) / (goal.scale - from.scale)
        show(t === 1 ? goal : { scale, x: from.x + (goal.x - from.x) * part, y: from.y + (goal.y - from.y) * part })
        if (t < 1) asked = requestAnimationFrame(step)
      }
      step(since)
    },
    coast([speedX, speedY], slide) {
      stop()
      if (Math.hypot(speedX, speedY) <= THROWN) return
      let [vx, vy, before] = [speedX, speedY, performance.now()]
      const step = (now: number) => {
        const time = Math.min(50, now - before)
        before = now
        slide(vx * time, vy * time)
        const slower = Math.exp(-time / GLIDE)
        vx *= slower
        vy *= slower
        if (Math.hypot(vx, vy) > SLOWEST) asked = requestAnimationFrame(step)
      }
      asked = requestAnimationFrame(step)
    },
    stop,
  }
}
