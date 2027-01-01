import type { Command, Element, Id } from '../core/types'
import type { Scene } from './scene'
import type { BoardState, Choices, Entry, Overlay, Touch } from './types'

/** What a tool can ask of the board. */
export interface Bench {
  /** The storey as it is now. Asked again each time, because it changes with the project. */
  scene(): Scene
  choices(): Choices
  choose(change: Partial<Choices>): void
  selected(): readonly Id[]
  select(ids: readonly Id[]): void
  /** A new id, such as "wall-k3f9x". */
  id(kind: string): Id
  /** One step to undo. False when the core refuses it: its reason is then shown. */
  run(label: string, commands: Command[]): boolean
  /** The same, for elements as they will be. */
  put(label: string, elements: readonly Element[]): boolean
  /** Shows why something is not done, until the next gesture. */
  refuse(reason: string): void
}

export interface View extends Pick<BoardState, 'isDrawing'> {
  overlay: Overlay[]
  entries: Entry[]
  hint: string
  /** Why what is shown cannot be kept. */
  refusal?: string | undefined
  hovered?: Id | null
}

/** One tool of the board, from the moment it is taken until another one is. */
export interface Tool {
  view(): View
  hover(touch: Touch | null): void
  down(touch: Touch): void
  move(touch: Touch): void
  up(touch: Touch): void
  abandon(): void
  type(field: string, value: number): string | null
  finish(): void
  /** Whether there was something to take back. */
  back(): boolean
  /** The project changed. */
  changed(): void
}

export type MakeTool = (bench: Bench) => Tool
