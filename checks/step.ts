import type { Visitor } from './visitor.ts'

/** iPad Air 13 inch, an ordinary laptop and a phone. */
export type DeviceName = 'ipad' | 'laptop' | 'phone'

interface Common {
  /** What holds for the architect, in plain words. */
  name: string
  /** In seconds. A step that lasts longer has failed. */
  limit: number
}

/** Questions to the server alone, without a browser. */
export interface ServerStep extends Common {
  on: 'server'
  run(address: URL): Promise<Note>
}

export interface BrowserStep extends Common {
  on: readonly DeviceName[]
  /**
   * Pixels of the 3D view for one point of the screen. Here the processor draws them: a sharp picture costs seconds, and a
   * visit needs several in one second. 0 is a device that cannot show 3D, for the steps that are not about it.
   */
  sharpness: 0 | 0.2 | 0.3 | 0.5 | 1
  /** Gets exactly what the address answers. Every other step is shown the invented examples, also where one signs in first. */
  isStranger?: true
  /** The services of maps may be asked, and may refuse: nothing of it counts as a complaint. */
  asksMaps?: true
  run(visitor: Visitor): Promise<Note>
}

export type Step = ServerStep | BrowserStep

/** What was measured, for the table. */
type Note = string | void

/** What an architect would see wrong. */
export class Wrong extends Error {}

/** This version does not have the feature yet, or this machine cannot tell. */
export class Skipped extends Error {}

export function must(holds: boolean, wrong: string): asserts holds {
  if (!holds) throw new Wrong(wrong)
}

export const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

/** Asks again until the answer is right. The message gets the last answer. */
export async function until<T>(ask: () => Promise<T>, isRight: (answer: T) => boolean, wrong: (answer: T) => string, patience = 15_000): Promise<T> {
  const end = Date.now() + patience
  for (;;) {
    const answer = await ask()
    if (isRight(answer)) return answer
    if (Date.now() > end) throw new Wrong(wrong(answer))
    await wait(150)
  }
}

export const metres = (value: number) => `${value.toFixed(2).replace('.', ',')} m`
export const millimetres = (value: number) => `${value.toFixed(1).replace('.', ',')} mm`
