import type { Command, Dig, DigSide, Id, LandHeight, LandMark, Path, Point, Project } from '../../core/types'
import type { Bench, Tool } from '../tool'
import type { BoardState, Touch } from '../types'

/** The drawing board of the land around a building: what the Pencil or the mouse does on its plan, without any screen. */

export type LandToolId = 'select' | 'plot' | 'point' | 'line' | 'flat' | 'well' | 'ramp'

/** No mark and no dig can have this identifier. */
export const PLOT = ':plot'

/** The outline of the plot. */
export interface Plot {
  id: typeof PLOT
  kind: 'plot'
  outline: Path
}

/** What can be chosen on the plan of the land. */
export type LandPart = LandMark | Dig | Plot

/** What the next part will be. Kept while the architect goes on drawing. */
export interface LandChoices {
  /** From where the next heights are measured. */
  above: LandHeight['above']
  /** What holds the earth beside the next dig. Null until the architect says it. */
  hold: DigSide['hold'] | null
}

export interface LandBoardState extends Pick<BoardState, 'storey' | 'isDrawing' | 'overlay' | 'entries' | 'hint'> {
  tool: LandToolId
  choices: LandChoices
  selected: Id | null
}

export interface LandBoard {
  state(): LandBoardState
  subscribe(listener: () => void): () => void
  /** The storey of the building that is shown, and that the hand holds on to. */
  setStorey(id: Id | null): void
  setTool(tool: LandToolId): void
  choose(change: Partial<LandChoices>): void
  select(id: Id | null): void

  hover(touch: Touch | null): void
  down(touch: Touch): void
  move(touch: Touch): void
  up(touch: Touch): void
  abandon(): void
  /** What a finger may do: select, never change. */
  tap(touch: Touch): void

  /** Gives the reason in French when the figure is refused. */
  type(field: string, value: number | null): string | null
  finish(): void
  back(): void
  remove(): string | null
  nudge(by: Point): string | null
  /** The project changed: by undo, by another screen or by the board itself. */
  update(project: Project): void
}

/** What a tool of the land can ask of its board. */
export interface LandBench extends Pick<Bench, 'scene' | 'id' | 'refuse'> {
  choices(): LandChoices
  selected(): LandPart | null
  select(id: Id | null): void
  run(label: string, commands: Command[]): boolean
  /** Keeps a part as it is now, in one step to undo, and chooses it. */
  put(label: string, part: LandPart): boolean
}

export type MakeLandTool = (bench: LandBench) => Tool
