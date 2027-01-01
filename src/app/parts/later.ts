import { lazy, type ComponentType } from 'react'
import { needed } from '../missing'

const ahead: Array<() => Promise<unknown>> = []

/** A screen whose code comes when it opens, or before, once the app has nothing else to do. */
export function later<Props>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
  ahead.push(load)
  return lazy(() => needed(load).then((View) => ({ default: View as ComponentType<unknown> }))) as unknown as ComponentType<Props>
}

/** In milliseconds: Safari does not say when it is idle. */
const PAUSE = 300
const idle = () => new Promise<void>((resolve) => {
  if ('requestIdleCallback' in window) requestIdleCallback(() => resolve())
  else setTimeout(resolve, PAUSE)
})

/** One after the other, so that they are there before the connection can be lost. */
export async function fetchAhead() {
  for (const load of ahead.splice(0)) {
    await idle()
    await load().catch(() => undefined)
  }
}
