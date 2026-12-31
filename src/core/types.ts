/**
 * The project format and the public contract of the project core.
 * Lengths and levels in metres, angles in degrees, areas in square metres.
 * Plan axes: x to the right, y up on the sheet. z is height above level 0.00.
 * The project holds inputs only. Everything calculated is derived.
 */

export type Id = string
export type Point = readonly [x: number, y: number]

// ---------------------------------------------------------------- values

export type Origin =
  | { kind: 'written'; sheet: Id; at?: Point; text?: string }
  | { kind: 'measured'; sheet: Id; at?: Point; precision: number }
  | { kind: 'architect' }

/** An unknown value is a real state. It is never replaced by a default. */
export type Value =
  | { status: 'unknown' }
  | { status: 'proposed'; value: number; origin: Origin; certainty: number }
  | { status: 'confirmed'; value: number; origin: Origin }

/** An element's own value, or the global value it follows. */
export type Param = Value | { global: Id }

export interface GlobalValue {
  id: Id
  name: string
  unit: 'm' | 'deg' | 'count'
  value: Value
}

// ---------------------------------------------------------------- vertical structure

export interface Level {
  id: Id
  name: string
  elevation: Value
}

/** A storey groups elements for display. Heights belong to elements, so split levels fit. */
export interface Storey {
  id: Id
  name: string
  /** 0 for the ground floor, negative for basements. */
  order: number
  level: Id
}

/** A height: a level, plus an offset when there is one. */
export interface Height {
  level: Id
  offset?: Param
}

// ---------------------------------------------------------------- shapes

/**
 * Points joined by straight segments. `bulges[i]` curves the segment that starts at point i:
 * tangent of a quarter of the arc angle, positive to the left of the direction of travel.
 */
export interface Path {
  points: Point[]
  bulges?: Record<number, number>
}

export type LayerRole = 'structure' | 'insulation' | 'cavity' | 'finish'

export interface Layer {
  name: string
  role: LayerRole
  thickness: Param
  material?: Id
}

/** Walls: layers from left to right of the direction of travel. Slabs and roofs: from top to bottom. */
export interface Assembly {
  id: Id
  name: string
  layers: Layer[]
}

// ---------------------------------------------------------------- elements

interface Base {
  id: Id
  storey: Id
  name?: string
}

export interface Wall extends Base {
  type: 'wall'
  path: Path
  assembly: Id
  /** Which part of the wall the path follows. */
  line: 'left' | 'centre' | 'right'
  base: Height
  top: Height
  external: boolean
  finish?: Id
}

export interface Opening extends Base {
  type: 'opening'
  wall: Id
  kind: 'window' | 'door' | 'glazed' | 'void'
  /** Distance along the wall path from its start to the nearest jamb. */
  position: Param
  width: Param
  /** Above the base of the wall. */
  sill: Param
  height: Param
  /** Door leaf: hinge at the first or last jamb, opening to the left or right of the path. */
  leaf?: { hinge: 'start' | 'end'; side: 'left' | 'right'; double?: boolean }
  /** Number of equal glazed panels. */
  panels?: number
  finish?: Id
}

export interface Slab extends Base {
  type: 'slab'
  outline: Path
  holes: Path[]
  assembly: Id
  /** Height of the top surface. */
  top: Height
}

export interface Roof extends Base {
  type: 'roof'
  outline: Path
  holes: Path[]
  assembly: Id
  /** Height of the top surface along the edges. */
  top: Height
  /** Slope of the roof plane that rises from each edge. An edge that is absent is a gable. Empty: flat roof. */
  slopes: Record<number, Param>
}

export interface Stair extends Base {
  type: 'stair'
  /** Centre line, from the first riser to the arrival. */
  path: Path
  /** At a corner of the centre line, the steps turn, or there is a flat landing. Steps when absent. */
  corners?: 'steps' | 'landing'
  width: Param
  risers: Param
  from: Height
  to: Height
  /** Waist thickness below the steps. */
  thickness: Param
}

export interface Pillar extends Base {
  type: 'pillar'
  outline: Path
  base: Height
  top: Height
  finish?: Id
}

export interface Railing extends Base {
  type: 'railing'
  path: Path
  base: Height
  height: Param
  style: 'bars' | 'glass' | 'solid'
  finish?: Id
}

export interface Lift extends Base {
  type: 'lift'
  outline: Path
  base: Height
  top: Height
}

export interface Footing extends Base {
  type: 'footing'
  outline: Path
  top: Height
  depth: Param
}

/** A named room or terrace. Its boundary and area are always derived from what surrounds `at`. */
export interface Room extends Base {
  type: 'room'
  at: Point
  use: 'interior' | 'terrace'
  /** Looks chosen for this room. Without one, the floor shows the slab below and the rest stays neutral. */
  finishes?: { floor?: Id; walls?: Id; ceiling?: Id }
  /** The area printed on the sheet, kept to be compared with the calculated one. */
  printedArea?: { value: number; origin: Origin }
}

/** A library item placed in the project: furniture or a person. */
export interface Item extends Base {
  type: 'item'
  model: Id
  at: Point
  rotation: number
  scale?: readonly [x: number, y: number, z: number]
  colour?: string
  variant?: string
}

export type Element =
  | Wall | Opening | Slab | Roof | Stair | Pillar | Railing | Lift | Footing | Room | Item

export type ElementType = Element['type']

// ---------------------------------------------------------------- sheets and written dimensions

export interface Sheet {
  id: Id
  name: string
  /** What the sheet shows. Unknown until the architect says so. */
  shows: { kind: 'plan'; storey: Id } | { kind: 'section'; section: Id } | { kind: 'elevation'; side: Id } | { kind: 'unknown' }
}

/** A figure read on a sheet, kept as written even when it disagrees with the others. */
export interface WrittenDimension {
  id: Id
  sheet: Id
  value: number
  /** `levels`: a height between two levels. `chain`: a total, compared with the sum of its parts. `length`: a figure on its own. */
  measures:
    | { kind: 'levels'; from: Id; to: Id }
    | { kind: 'chain'; parts: Id[] }
    | { kind: 'length'; label: string }
}

// ---------------------------------------------------------------- views and settings

/** A cut along a line. The view looks to the left of the direction from `from` to `to`. */
export interface SectionLine {
  id: Id
  name: string
  from: Point
  to: Point
}

/** A façade seen from outside. `towards` is the direction of sight in plan, in degrees from +x, anticlockwise. */
export interface ElevationView {
  id: Id
  name: string
  towards: number
}

export interface Finish {
  id: Id
  name: string
  pattern: 'brick' | 'concrete' | 'render' | 'wood' | 'metal' | 'glass' | 'tiles' | 'plain'
  colour: string
}

export interface Settings {
  /** Direction of north in plan, in degrees from +x, anticlockwise. */
  north: Value
  location: { latitude: number; longitude: number; name?: string } | null
  /** Where room areas are measured. */
  areaRule: 'finished-faces' | 'structure-faces' | null
  sheetFormat: 'A4' | 'A3' | 'A2' | 'A1' | 'A0' | null
  /** Drawing scales as denominators: 50 means 1:50. */
  scales: { plan: number | null; section: number | null; elevation: number | null }
  /** Height above the floor at which plans are cut, in metres. A drawing choice. */
  planCut: number | null
  titleBlock: { project: string; client: string; author: string } | null
  tolerance: { length: number; ratio: number; uncertain: number; area: number }
}

// ---------------------------------------------------------------- the project

export interface Project {
  format: 1
  id: Id
  name: string
  settings: Settings
  globals: Record<Id, GlobalValue>
  levels: Record<Id, Level>
  storeys: Record<Id, Storey>
  assemblies: Record<Id, Assembly>
  finishes: Record<Id, Finish>
  elements: Record<Id, Element>
  sheets: Record<Id, Sheet>
  dimensions: Record<Id, WrittenDimension>
  sections: Record<Id, SectionLine>
  elevations: Record<Id, ElevationView>
  /** Answers already given to a contradiction, so that it is never asked twice. */
  settled: Record<Id, { choice: number | 'keep'; note?: string }>
}

// ---------------------------------------------------------------- commands

export type Collection =
  | 'globals' | 'levels' | 'storeys' | 'assemblies' | 'finishes' | 'elements'
  | 'sheets' | 'dimensions' | 'sections' | 'elevations'

/** The path of a value inside an entry, such as ['width'] or ['layers', 0, 'thickness']. */
export type Field = ReadonlyArray<string | number>

export type Command =
  | { do: 'add'; to: Collection; entry: { id: Id } & Record<string, unknown> }
  | { do: 'set'; in: Collection; id: Id; field: Field; to: unknown }
  | { do: 'remove'; from: Collection; id: Id }
  | { do: 'move'; ids: Id[]; by: Point }
  | { do: 'copy-storey'; from: Id; to: Id; ids: Record<Id, Id> }
  | { do: 'settings'; field: Field; to: unknown }
  | { do: 'rename'; name: string }
  /** Gives a value to every place a question covers. */
  | { do: 'answer'; question: Id; value: number | 'keep' }
  /** Turns proposed values into confirmed ones. Architect only. */
  | { do: 'accept'; values: Array<{ in: Collection; id: Id; field: Field }> }

export type Author = 'architect' | 'claude'

// ---------------------------------------------------------------- what the core answers

export type OutputId =
  | `solid:${Id}` | `room:${Id}` | `plan:${Id}` | `section:${Id}` | `elevation:${Id}` | 'tables'

export interface Question {
  id: Id
  kind: 'missing' | 'contradiction' | 'area'
  /** 1: levels, outline and storey heights. 2: walls, slabs and stairs. 3: openings and details. */
  importance: 1 | 2 | 3
  /** In French, ready to display. */
  text: string
  candidates: Array<{ value: number; origin: Origin | { kind: 'calculated' }; label: string }>
  difference?: number
  concerns: Array<{ in: Collection; id: Id; field?: Field }>
}

export interface Warning {
  id: Id
  /** In French, ready to display. */
  text: string
  concerns: Id[]
}

export interface Refusal {
  ok: false
  /** Which command of the group was refused. Nothing in the group is applied. */
  index: number
  /** In French, ready to display. */
  reason: string
}

export interface Accepted {
  ok: true
  project: Project
  changed: OutputId[]
}
