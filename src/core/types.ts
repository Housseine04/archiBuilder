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
  /** Asked of Claude by the architect: `text` is what the request was called. Still to be accepted, as all that Claude writes. */
  | { kind: 'request'; text: string }

/** A figure found for a value, such as one of those that two sheets give. */
export interface Candidate {
  value: number
  origin: Origin
  certainty: number
}

/**
 * An unknown value is a real state. It is never replaced by a default. Its `candidates` were found, and none of them is held for true.
 * Those of a proposed value were found beside it: it is shown until the architect chooses.
 */
export type Value =
  | { status: 'unknown'; candidates?: Candidate[] }
  | { status: 'proposed'; value: number; origin: Origin; certainty: number; candidates?: Candidate[] }
  | { status: 'confirmed'; value: number; origin: Origin }

/** An element's own value, or the global value it follows. */
export type Param = Value | { global: Id }

export interface GlobalValue {
  id: Id
  name: string
  unit: 'm' | 'deg' | 'count'
  value: Value
}

/**
 * What Claude saw on a sheet, and where. A shape or a name has no `Value` of its own, so this says whether the architect has accepted it.
 * Absent from what the architect drew.
 */
export type Seen =
  | { status: 'proposed'; origin: Origin; certainty: number }
  | { status: 'confirmed'; origin: Origin }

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
  /** Where a visit of this storey begins, when the architect chose it. `towards` is the direction of sight in plan, in degrees from +x, anticlockwise. */
  visit?: { at: Point; towards: number }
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
  /**
   * Where single points come from, when the `seen` of the element does not say it. It goes with the place and not with the order of the points:
   * once a point has left `at`, it has lost this origin.
   */
  sources?: Array<{ at: Point; seen: Seen }>
}

/** `unknown`: a layer that was seen, and that nobody has explained yet. */
export type LayerRole = 'structure' | 'insulation' | 'cavity' | 'finish' | 'unknown'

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
  seen?: Seen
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
  /** What covers it, up to its top. */
  cap?: WallCap
  /** Its part above a height, when it is made of something else, such as the thinner top of a parapet: flush with a face of the wall, or in its middle. */
  upper?: { from: Height; assembly: Id; flush: Wall['line'] }
}

export interface WallCap {
  thickness: Param
  /** How far it goes past the left and the right face. */
  left?: Param
  right?: Param
  finish?: Id
}

export interface Opening extends Base {
  type: 'opening'
  wall: Id
  kind: 'window' | 'door' | 'glazed' | 'void'
  /** Distance along the wall path from its start to the nearest jamb. */
  position: Param
  /** What stands at `position` as long as the width is not known, when it is not the nearest jamb. It goes away with the question. */
  anchor?: 'middle' | 'end'
  width: Param
  /** Above the base of the wall. */
  sill: Param
  height: Param
  /** Where its bottom and its top follow a level. They count in place of `sill` and of `height`: read them with `sizesOf`. */
  sillAt?: Height
  headAt?: Height
  /**
   * Angles of the jambs that are not square to the wall, in degrees from the direction of the path, anticlockwise: at 45, a jamb goes forward
   * as it goes to the left. `position` and `width` are then measured on the path.
   */
  jambs?: { start?: Param; end?: Param }
  /** Door leaf: hinge at the first or last jamb, opening to the left or right of the path. */
  leaf?: { hinge: 'start' | 'end'; side: 'left' | 'right'; double?: boolean }
  /** Number of equal glazed panels. */
  panels?: number
  /** In place of `panels` when they are not equal: from the first jamb to the middle of each upright between them. */
  mullions?: Param[]
  /** Bars across: from the bottom of the opening to the middle of each. */
  transoms?: Param[]
  ledge?: Ledge
  finish?: Id
}

/** A sill that comes out of a face of the wall, under the opening. */
export interface Ledge {
  side: 'left' | 'right'
  out: Param
  thickness: Param
  /** How far it goes past each jamb. */
  beside?: Param
  finish?: Id
}

export interface Slab extends Base {
  type: 'slab'
  outline: Path
  holes: Path[]
  assembly: Id
  /** Height of the top surface. */
  top: Height
  /** The finish of the edge around its outline, such as that of the façade above it. Without one, its layers are seen. */
  edge?: Id
}

export interface Roof extends Base {
  type: 'roof'
  outline: Path
  holes: Path[]
  assembly: Id
  /** Height of the top surface along the edges. */
  top: Height
  /**
   * Slope of the roof plane that rises from each edge. An edge that is absent is a gable. Empty: flat roof.
   * The edges of the holes are counted after those of the outline.
   */
  slopes: Record<number, Param>
  /** What an edge has besides its slope. */
  sides?: Record<number, RoofSide>
  /** Height above `top` at which the slopes are cut flat. */
  flatAbove?: Param
  /** How the layers end at the low edges: upright when absent, or at right angles to the slope. */
  eaves?: 'plumb' | 'square'
  /** As that of a slab. */
  edge?: Id
  openings?: RoofOpening[]
}

export interface RoofSide {
  /** How far the roof goes past the edge, measured in plan. Without it, the edge is where the roof ends. A slope goes on downwards. */
  overhang?: Param
  /** The edge is a gable up to this height above `top`, and the slope starts there: a half hip. */
  gable?: Param
  /** A second slope, from this height above the start of the first one: a mansard. */
  upper?: { height: Param; slope: Param }
}

interface RoofPlace {
  id: Id
  name?: string
  /** The edge from which the slope that carries it rises. */
  side: number
  /** Distance along the edge, from its first point to the nearest side of the opening. */
  position: Param
  /** From the edge to the lowest side of the opening, measured up the slope. */
  up: Param
  width: Param
  finish?: Id
}

/** A roof window: `length` is measured up the slope. */
export interface RoofWindow extends RoofPlace {
  kind: 'window'
  length: Param
}

/** A dormer. Its roof has the layers of the roof that carries it. */
export interface RoofDormer extends RoofPlace {
  kind: 'dormer'
  /** From the slope to the top of its own roof, at its front face. */
  height: Param
  /** Thickness of its front wall and of its cheeks. */
  walls: Param
  /** Slopes of its roof that rise from its front and from its two sides. Empty: a flat one. */
  slopes: { front?: Param; sides?: Param }
  /** On its front and its two sides. */
  overhang?: Param
  /** The window in its front, seen from outside: from the left end and from the foot of the front. */
  window?: { position: Param; sill: Param; width: Param; height: Param } & Pick<Opening, 'panels' | 'mullions' | 'transoms' | 'finish'>
}

export type RoofOpening = RoofWindow | RoofDormer

export interface Stair extends Base {
  type: 'stair'
  /** Centre line, from the first riser to the arrival. */
  path: Path
  /** At a corner of the centre line, the steps turn, or there is a flat landing. Steps when absent. */
  corners?: 'steps' | 'landing'
  /** Landings elsewhere than at a corner: along the centre line, from its start to the nearest edge of each. */
  landings?: Array<{ at: Param; length: Param }>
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
  /** The stair that it follows. Over its steps, `height` is counted from their noses. `base` counts where the path is beside them. */
  stair?: Id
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
  holes?: Path[]
  top: Height
  depth: Param
  /** Where it ends is not known: the outline is only what was seen of it. */
  extent?: 'unknown'
}

/** A named room or terrace. Its boundary and area are always derived from what surrounds `at`. */
export interface Room extends Base {
  type: 'room'
  at: Point
  /** `void`: the open part of a double height, or a duct between its walls. It has a name and a boundary, and no area. */
  use: 'interior' | 'terrace' | 'void'
  /** Looks chosen for this room. Without one, the floor shows the slab below and the rest stays neutral. */
  finishes?: { floor?: Id; walls?: Id; ceiling?: Id }
  /** The area printed on the sheet, kept to be compared with the calculated one. */
  printedArea?: { value: number; origin: Origin }
}

/** Where a room ends without a wall. It divides the areas, and stands nowhere in 3D. */
export interface Limit extends Base {
  type: 'limit'
  path: Path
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
  | Wall | Opening | Slab | Roof | Stair | Pillar | Railing | Lift | Footing | Room | Limit | Item

export type ElementType = Element['type']

// ---------------------------------------------------------------- sheets and written dimensions

export interface Sheet {
  id: Id
  name: string
  /** What the sheet shows. Unknown until the architect says so. */
  shows: { kind: 'plan'; storey: Id } | { kind: 'roof' } | { kind: 'section'; section: Id } | { kind: 'elevation'; side: Id } | { kind: 'unknown' }
  /** Size of the straightened picture in pixels. The picture itself is kept beside the project, never in it. */
  size?: readonly [width: number, height: number]
  /** The original file, kept beside the project. The pages of a PDF share it. */
  file?: { id: Id; name: string }
  /** How the picture lies in what it shows, once its scale is set: `at` is its bottom left corner, in metres. For a plan, project axes. */
  placed?: { at: Point; rotation: number; metresPerPixel: number }
  /**
   * What of the original file it shows, so that the straight picture can always be made again. The corners go clockwise from the top left one
   * as the sheet is read, in pixels of the original, or in points for the page of a PDF.
   */
  source?: { page?: number; corners: readonly [Point, Point, Point, Point]; evened: boolean }
}

/** A place of the model where a written length can start or end. A figure outlives what it measures, so what this names may be gone. */
export type Bound =
  | { kind: 'level'; level: Id }
  /** One of its faces, or the line of its path: all along it, or at one of its ends. */
  | { kind: 'wall'; wall: Id; face: 'left' | 'right' | 'path'; end?: 'start' | 'end' }
  | { kind: 'opening'; opening: Id; edge: 'start' | 'end' | 'sill' | 'head' }
  /** A point of its path, or of its outline followed by its holes. */
  | { kind: 'point'; element: Id; point: number }
  /** The `top` of a sloped roof is along its edges, and its `ridge` is its highest line. */
  | { kind: 'top' | 'bottom' | 'ridge'; element: Id }

/** What a written length runs between in the model, so that the two can be compared. */
export interface Tie {
  from: Bound
  to: Bound
  /** The direction in plan along which it is measured, in degrees from +x, anticlockwise. Without it: square to a face, or else from one place straight to the other. */
  along?: number
  /** How sure it is that the figure measures this. The `seen` of the dimension is about the figure. Absent when the architect said so. */
  seen?: Seen
}

/** A figure read on a sheet, kept as written even when it disagrees with the others. */
export interface WrittenDimension {
  id: Id
  sheet: Id
  value: number
  /** Its two ends on the straightened picture, in pixels from the top left corner. Twice the same place when only the figure is known. */
  at?: readonly [Point, Point]
  seen?: Seen
  /** `levels`: a height between two levels. `chain`: a total, compared with the sum of its parts. `length`: a figure on its own. */
  measures:
    | { kind: 'levels'; from: Id; to: Id }
    | { kind: 'chain'; parts: Id[]; between?: Tie }
    | { kind: 'length'; label: string; between?: Tie }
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

/** Drawing choices of the architect. They change what is printed, never the building. */
export interface DrawingStyle {
  /** Factors on every line width and on every text size. */
  lines?: number
  texts?: number
  font?: 'sans' | 'serif' | 'narrow' | 'hand'
  /** Colour of what is cut, and whether its layers show or it is filled in one tone. */
  cut?: { look: 'layers' | 'solid' | 'empty'; colour?: string }
  dimensions?: { ends?: 'tick' | 'arrow' | 'dot'; unit?: 'cm' | 'm'; show?: 'all' | 'outside' | 'none' }
  /** Parts that can be left out. Shown when absent. */
  hides?: ReadonlyArray<'furniture' | 'areas' | 'room-names' | 'levels' | 'finishes' | 'doors' | 'north' | 'scale-bar' | 'section-marks'>
  /** A version to be shown: nothing marks what is still to be confirmed, and one line of the title block says it. */
  presentation?: boolean
  /** The people of the library. They are not shown when absent. */
  people?: boolean
  block?: {
    place?: 'corner' | 'bottom' | 'right'
    /** A small PNG or SVG, as a data address. */
    logo?: string
    /** More lines of the title block, such as a phase, a sheet number or a date. */
    lines?: ReadonlyArray<{ label: string; text: string }>
  }
}

// ---------------------------------------------------------------- croquis

export type CroquisId = 'angle' | 'site' | 'volume' | 'section' | 'plans' | 'facades'

export interface CroquisHand {
  tool?: 'ink' | 'pencil' | 'felt'
  /** From 0, careful, to 1, quick. */
  looseness?: number
  /** Another number gives another drawing of the same thing. */
  seed?: number
}

/** What a note is about: an element, a place in it when `at` is given, a place of the building, or the croquis as a whole. */
export interface CroquisAnchor {
  element?: Id
  at?: readonly [x: number, y: number, z: number]
}

/** What the architect wrote on a croquis, typed or with the Pencil. */
export interface CroquisNote {
  croquis: CroquisId
  on: CroquisAnchor
  /** From what it is about to the middle of the note, in millimetres of an A3 sheet. Without it, the app finds a place. */
  away?: Point
  text?: string
  /** Lines of the Pencil in millimetres of an A3 sheet, from the middle of the note, with the pressure between 0 and 1. */
  strokes?: ReadonlyArray<ReadonlyArray<readonly [x: number, y: number, pressure: number]>>
}

/** What the architect changed in a fact that the app writes. */
export interface CroquisFact {
  away?: Point
  isHidden?: boolean
  /** `was` is what the app said when the architect wrote something else. */
  text?: { now: string; was: string }
}

/** How the croquis are drawn and what is written on them. Nothing here changes the building. */
export interface CroquisChoices {
  hand?: CroquisHand
  /** Direction of sight in plan, in degrees from +x, anticlockwise, and whether one looks from the street or from above. */
  towards?: number
  eye?: 'street' | 'above'
  section?: Id
  /** Parts that can be left out. Shown when absent. */
  hides?: ReadonlyArray<'facts'>
  /** Scale figures. They are not shown when absent. */
  people?: boolean
  /** Rooms that the architect counts as serving, or as served, whatever their name says. */
  serving?: Record<Id, boolean>
  notes?: Record<Id, CroquisNote>
  facts?: Record<Id, CroquisFact>
}

/** The parts of a building seen from above, in metres to the east and north of the centre of the extract, to the centimetre. As `Polygon` of src/plan. */
export type SiteOutline = Array<{ outer: Point[]; holes: Point[][] }>

/** What the architect changed of a neighbour or a tree of the maps. Never empty: without a change, there is no correction. */
export interface Correction {
  /** It is not shown and casts no shadow. What else was changed of it waits. */
  hidden?: true
  /** From the ground. */
  height?: number
  /** Redrawn by the architect, in place of the outline of the map. */
  outline?: SiteOutline
  /** How far it stands from its place on the map, to the east and north. Never with `outline`, which says where it is. */
  moved?: Point
}

/** A building or a tree that the architect drew. While it has no height, the rule of `heights` counts, as for those of the maps. */
export type OwnThing = { outline: SiteOutline; height?: number } | { at: Point; height?: number }

/** The real neighbourhood of the project. What the maps gave is kept beside the project, never in it. */
export interface Surroundings {
  /** The extract of the maps, a file with this name. */
  extract: Id
  /** Where the origin of the project lies, in metres to the east and north of the centre of the extract. The direction of north turns it. */
  at: Point
  /** Height of level 0.00 above the sea, as the relief of the extract gives heights. */
  zero: Value
  /** Given once for what the maps do not say: the height of one storey, of a whole building and of a tree. */
  heights: { storey: Value; building: Value; tree: Value }
  /** Neighbours and trees of the maps that the architect took away or changed. */
  corrections: Record<Id, Correction>
  /** Buildings and trees that the maps do not have, or that are planned. Their names begin with « a- », which no name of the maps does. */
  own?: Record<Id, OwnThing>
  /** Written wherever the surroundings are shown, as the licences ask. */
  credits: Array<{ text: string; link: string }>
}

// ---------------------------------------------------------------- the ground

/** A height on the land: above level 0.00, or above the sea as on the plan of a surveyor. */
export interface LandHeight {
  above: 'zero' | 'sea'
  value: Value
}

export type LandMark = { id: Id; name?: string } & (
  | { kind: 'point'; at: Point; height: LandHeight }
  /** With `end`, the line goes evenly from one height to the other, as a kerb does. Without, it is level, as a contour line. */
  | { kind: 'line'; path: Path; height: LandHeight; end?: LandHeight }
  /** Two flat areas that touch have an upright step between them. Inside a larger one, the smaller one counts. */
  | { kind: 'flat'; outline: Path; height: LandHeight }
)

/** What holds the ground on one side of something dug. */
export type DigSide =
  /** A retaining wall around the outline, from the bottom up to the ground. */
  | { hold: 'wall'; thickness: Param }
  /** In degrees from the horizontal. */
  | { hold: 'slope'; angle: Param }
  /** Cut upright: against the building, or where one comes in. */
  | { hold: 'nothing' }

export type Dig = { id: Id; name?: string } & (
  /** A light well or a yard. One side for each side of the outline, which is the clear space at the bottom. */
  | { kind: 'well'; outline: Path; bottom: Height; sides: DigSide[] }
  /** A ramp along its centre line, with an even slope. */
  | { kind: 'ramp'; path: Path; width: Param; from: Height; to: Height; left: DigSide; right: DigSide }
)

/** What the architect says of the land. The building is taken out of it by itself. */
export interface Ground {
  /** How far the ground is drawn, such as the limits of the plot. */
  outline: Path
  marks: LandMark[]
  digs: Dig[]
  /** Height of level 0.00 above the sea, for a project without surroundings. Read it with `zeroOf`. */
  zero?: Value
}

export interface Settings {
  /** Direction of north in plan, in degrees from +x, anticlockwise. */
  north: Value
  location: { latitude: number; longitude: number; name?: string } | null
  /** Where room areas are measured. */
  areaRule: 'finished-faces' | 'structure-faces' | null
  /** Under a slope, the area of a room counts where its ceiling is at least this high. */
  headroom?: Value
  /** From this difference in height, two floors side by side are two rooms. */
  roomStep?: Value
  /** Whether the area of a room counts the stairs in it, and the hole where one arrives. Absent: not chosen yet. */
  stairsInRooms?: boolean
  sheetFormat: 'A4' | 'A3' | 'A2' | 'A1' | 'A0' | null
  /** Drawing scales as denominators: 50 means 1:50. */
  scales: { plan: number | null; section: number | null; elevation: number | null }
  /** Height above the floor at which plans are cut, in metres. A drawing choice. */
  planCut: number | null
  titleBlock: { project: string; client: string; author: string } | null
  /** How the drawings look. Whatever is absent keeps the look of the app. */
  style?: DrawingStyle
  croquis?: CroquisChoices
  around?: Surroundings
  /** Height of the ground outside above level 0.00, wherever `ground` says nothing. */
  groundLevel?: Value
  ground?: Ground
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
  /** Answers already given to a contradiction, so that it is never asked twice. Under `later:` and its identifier, a question that was put off. */
  settled: Record<Id, { choice: number | 'keep'; note?: string }>
  /** What Claude put something else in the place of, until the architect reviews it. By place, such as « elements/wall1 ». */
  replaced?: Record<string, Replaced>
}

/**
 * The fields as they were, with null for one that was absent, or all of them when Claude removed the entry.
 * Null itself when Claude added an entry that has no other way to say that it is proposed.
 */
export type Replaced = Readonly<Record<string, unknown>> | null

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
  /**
   * Gives a value to every place a question covers. `moves` and `way` are those of the candidate that was chosen.
   * `keep` leaves everything as it is and closes the question. `later` leaves it open, after the others.
   */
  | { do: 'answer'; question: Id; value: number | 'keep' | 'later'; moves?: Id[]; way?: number }
  /** Turns proposed values into confirmed ones. Architect only. */
  | { do: 'accept'; values: Array<{ in: Collection; id: Id; field: Field }> }
  /** Ends what `replaced` says of an entry: it stays as Claude left it, or is as before again. Architect only. */
  | { do: 'review'; in: Collection; id: Id; keep: boolean }

export type Author = 'architect' | 'claude'

// ---------------------------------------------------------------- what the core answers

export type OutputId =
  | `solid:${Id}` | `room:${Id}` | `plan:${Id}` | `section:${Id}` | `elevation:${Id}` | 'tables'
  /** The building seen from above. Only when it has a sloped roof. */
  | 'roof-plan'
  /** The land in 3D. Only when the settings say something of it. */
  | 'ground'

export interface Question {
  id: Id
  /**
   * `choice`: one of its candidates is the answer, and their values only number them. `drawing`: no figure answers it, something has to be drawn.
   */
  kind: 'missing' | 'contradiction' | 'area' | 'choice' | 'drawing'
  /** 1: levels, outline and storey heights. 2: walls, slabs and stairs. 3: openings and details. */
  importance: 1 | 2 | 3
  /** In French, ready to display. */
  text: string
  /** What the answer counts. Metres when absent. */
  unit?: GlobalValue['unit']
  /**
   * `moves` names the elements and the levels that an answer moves, as its label does. Two candidates can have the same value and move
   * other elements, or the other side of the same one: `way` then tells them apart. `answersTo` gives what each one does, before it is accepted.
   */
  candidates: Array<{ value: number; origin: Origin | { kind: 'calculated' }; label: string; moves?: Id[]; way?: number }>
  difference?: number
  concerns: Array<{ in: Collection; id: Id; field?: Field }>
  /** The setting that takes the answer, such as ['groundLevel']. `concerns` are then the parts of the building that need it. */
  setting?: Field
  /** The architect does not know yet. It stays open, after the others. */
  isLater?: boolean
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
