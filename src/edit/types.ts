import type { Command, Finish, Id, Item, Opening, Param, Point, Project, Railing, Room, Settings, Stair, Value, Wall } from '../core/types'

/**
 * The drawing board: what the Pencil or the mouse does on the plan of a storey, without any screen.
 * Everything is in project axes and metres. Nothing changes in the project before a gesture ends, and one gesture is one step to undo.
 */

export type ToolId =
  | 'select' | 'wall' | 'opening' | 'slab' | 'roof' | 'stair' | 'railing' | 'pillar' | 'lift' | 'footing' | 'room' | 'limit' | 'item' | 'section'

/** What the next element will be. Kept while the architect goes on drawing. A value that was not given stays unknown and becomes a question. */
export interface Choices {
  wall: Pick<Wall, 'assembly' | 'line' | 'external' | 'base' | 'top'> | null
  opening: Pick<Opening, 'kind' | 'width' | 'height' | 'sill' | 'leaf' | 'panels'>
<<<<<<< ours
  /** Slabs and roofs: their composition and the level of their top, along the edges of a sloped roof. */
=======
  /** What was given last for the other kinds of opening. */
  openings?: Partial<Record<Opening['kind'], Choices['opening']>>
  /** Slabs, flat roofs: their composition and the level of their top. */
>>>>>>> theirs
  slab: { assembly: Id; level: Id } | null
  roof: {
    assembly: Id
    level: Id
    /** Which sides get a slope: none when absent, the longest one, those along it, or all. */
    form?: 'flat' | 'one' | 'two' | 'all'
    /** The slope that the architect gave last. */
    slope?: Value
    /** What is drawn inside the roof that is selected: a hole through it when absent, a roof window or a dormer. */
    draws?: 'hole' | 'window' | 'dormer'
  } | null
  stair: Pick<Stair, 'width' | 'risers' | 'thickness' | 'from' | 'to'> & { corners: 'steps' | 'landing' } | null
  railing: Pick<Railing, 'height' | 'style'>
  /** Sides of a rectangular pillar. */
  pillar: { width: Value; depth: Value }
  footing: { depth: Param }
  room: Pick<Room, 'use'> & { name: string }
  item: Pick<Item, 'model' | 'variant' | 'colour' | 'rotation'> | null
}

/** Where the hand is. */
export interface Touch {
  at: Point
  /** Distance that counts as touching, in metres: it depends on the zoom, and is larger for a finger than for the Pencil. */
  reach: number
  /** Asks for the exact place, without any help: Alt on a keyboard, or the magnet switched off. */
  isFree?: boolean
  /** Keeps to the axes of the building, or adds to the selection: Shift on a keyboard. */
  isStraight?: boolean
}

/** What the board draws over the plan while something is being made. */
export type Overlay =
  /** The element as it will be, drawn like the plan. `isRefused` when it cannot be kept there. */
  | { kind: 'ghost'; rings: Point[][]; isRefused: boolean }
  | { kind: 'line'; points: Point[]; closed: boolean; look: 'axis' | 'guide' | 'selected' | 'hovered' }
  /** The point that will be taken, and why. */
  | { kind: 'snap'; at: Point; to: 'end' | 'wall' | 'middle' | 'crossing' | 'alignment' | 'angle' | 'close' }
  /** Where walls that should meet leave something open. */
  | { kind: 'fault'; at: Point }
  /** A figure beside what it measures. `field` tells which one a typed number replaces. */
  | { kind: 'measure'; from: Point; to: Point; value: number; field: string | null }
  /** Something to pull. */
  | { kind: 'handle'; at: Point; id: string; shape: 'point' | 'side' | 'turn' }

/** A figure that can be typed now, such as the length of the wall being drawn. */
export interface Entry {
  field: string
  /** In French. */
  label: string
  unit: 'm' | 'deg' | 'count'
  value: number | null
  /** Where its two ends are on the sheet, when the architect can choose the one that stays. */
  ends?: readonly [start: string, end: string]
}

/** A figure given for an entry. `stays` is the end that does not move, the start unless it is said. */
export interface Typed {
  field: string
  value: number
  stays?: 'start' | 'end'
}

export interface BoardState {
  storey: Id | null
  tool: ToolId
  choices: Choices
  selected: readonly Id[]
  /** Which hole of the selected floor or roof is chosen: it is then what « Supprimer » takes away. */
  hole: number | null
  hovered: Id | null
  /** Something is started and not finished: a wall whose next point is awaited, an outline that is not closed. */
  isDrawing: boolean
  overlay: readonly Overlay[]
  entries: readonly Entry[]
  /** One short sentence in French: what to do next, or why something was refused. */
  hint: { text: string; isRefusal: boolean } | null
}

export interface Board {
  state(): BoardState
  subscribe(listener: () => void): () => void
  setStorey(id: Id | null): void
  setTool(tool: ToolId): void
  choose(change: Partial<Choices>): void
  select(ids: readonly Id[]): void

  /** A pointer that draws. `hover` is the Pencil above the glass, or a mouse without its button. */
  hover(touch: Touch | null): void
  down(touch: Touch): void
  move(touch: Touch): void
  up(touch: Touch): void
  /** The system took the pointer away: nothing of the gesture stays. */
  abandon(): void
  /** What a finger may do: select, never change. */
  tap(touch: Touch): void

  /** A figure typed for one of the `entries`. It wins over the hand. Gives the reason in French when it is refused. */
  type(field: string, value: number, stays?: Typed['stays']): string | null
  /** Shows what a figure would change while it is typed. Null when there is no figure any more. */
  preview(typed: Typed | null): void
  /** Ends what is being drawn: Enter, or the last point touched again. */
  finish(): void
  /** Takes back the last point, or leaves the tool, or forgets the selection: Escape. */
  back(): void

  /** On the selection. Each one is a step to undo and gives the reason in French when it is refused. */
  remove(): string | null
  duplicate(): string | null
  nudge(by: Point): string | null
  turn(degrees: number): string | null
  /** The hinge or the side of a door, the direction of a stair, the outside of a wall. */
  flip(what: 'hinge' | 'side' | 'direction'): string | null
  /** The project changed: by undo, by another screen or by the board itself. */
  update(project: Project): void
}

export type CreateBoard = (
  project: Project,
  /** Gives the reason in French when the change is refused, or null. */
  run: (label: string, commands: Command[]) => string | null,
) => Board

/** What is asked when a project starts. Null or unknown means "later": it becomes a question and never a hidden value. */
export interface StartAnswers {
  name: string
  titleBlock: Settings['titleBlock']
  sheetFormat: Settings['sheetFormat']
  scales: Settings['scales']
  planCut: Settings['planCut']
  areaRule: Settings['areaRule']
  north: Value
  location: Settings['location']
  /** From the lowest to the highest. `height` goes from this floor to the next one, or to the top of the roof for the last storey. */
  storeys: Array<{ name: string; order: number; height: Value }>
  /** Compositions to start with. A thickness that is not known yet is asked later. */
  assemblies: Array<{ use: 'external-wall' | 'bearing-wall' | 'partition' | 'floor' | 'roof'; name: string; thickness: Value }>
  finishes: Finish[]
}

/** Furnishes one room by its name and shape. Null when nothing is known to fit. */
export type Furnish = (project: Project, room: Id) => { label: string; commands: Command[] } | null
