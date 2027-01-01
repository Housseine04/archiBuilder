import type { Locator } from '@playwright/test'
import { must, wait } from './step.ts'
import type { Visitor } from './visitor.ts'

/** What the architect does with the fingers, the Pencil or the mouse, sent to the browser as the device would. */

export type Spot = readonly [x: number, y: number]

const MOVES = 8
/** In milliseconds. */
const PACE = 16
/** The hand rests before it leaves, so that nothing glides. */
const REST = 150

const between = (from: Spot, to: Spot, share: number): Spot => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]

/** A hand does not wait until the page has drawn where it was. */
async function stroke(move: (share: number) => Promise<unknown>) {
  const sent: Array<Promise<unknown>> = []
  for (let i = 1; i <= MOVES; i++) {
    const one = move(i / MOVES)
    // When the page is closed meanwhile, it is `all` that tells it.
    one.catch(() => undefined)
    sent.push(one)
    await wait(PACE)
  }
  await Promise.all(sent)
  await wait(REST)
}

/** Each list says where the fingers are at one moment. */
export function fingers({ session }: Visitor) {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', spots: readonly Spot[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: spots.map(([x, y], id) => ({ x, y, id })) })
  return {
    down: (...spots: Spot[]) => send('touchStart', spots),
    move: (...spots: Spot[]) => send('touchMove', spots),
    up: () => send('touchEnd', []),
    async drag(from: readonly Spot[], to: readonly Spot[]) {
      await send('touchStart', from)
      await stroke((share) => send('touchMove', from.map((spot, n) => between(spot, to[n]!, share))))
      await send('touchEnd', [])
    },
  }
}

/** The tip that draws and points: the Pencil on the iPad, the mouse on the laptop. */
export function tip({ session, device }: Visitor) {
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [x, y]: Spot, isDown: boolean) =>
    session.send('Input.dispatchMouseEvent', {
      type, x, y, button: isDown || type === 'mouseReleased' ? 'left' : 'none', buttons: isDown ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: device === 'laptop' ? 'mouse' : 'pen',
    })
  return {
    async tap(at: Spot) {
      await send('mouseMoved', at, false)
      await send('mousePressed', at, true)
      await send('mouseReleased', at, false)
    },
    async drag(from: Spot, to: Spot) {
      await send('mouseMoved', from, false)
      await send('mousePressed', from, true)
      await stroke((share) => send('mouseMoved', between(from, to, share), true))
      await send('mouseReleased', to, false)
    },
  }
}

/** With the finger on a phone, with the tip elsewhere. */
export async function point(visitor: Visitor, at: Spot) {
  if (visitor.device !== 'phone') return tip(visitor).tap(at)
  const hand = fingers(visitor)
  await hand.down(at)
  await hand.up()
}

export async function placeOf(what: Locator, words: string) {
  const box = await what.boundingBox()
  must(box !== null, `${words} is not on the screen`)
  return { ...box, middle: [box.x + box.width / 2, box.y + box.height / 2] as Spot }
}
