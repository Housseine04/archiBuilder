import type { AroundModel } from '../around/types'
import type { Finish, Id } from '../core/types'
import type { Land } from '../ground/types'
import type { Texture, TextureOf } from '../library/types'
import type { Shape } from '../shapes/types'

/** What the viewer needs to know about the building beside its shapes. */
export interface Scene {
  storeys: Array<{ id: Id; name: string; order: number; elevation: number | null }>
  finishes: Finish[]
  /** Labels in 3D. `at` is in project axes, on the floor of the room. */
  rooms: Array<{ id: Id; name: string; storey: Id; area: number | null; at: readonly [number, number, number]; boundary: ReadonlyArray<readonly [number, number]> | null }>
  /** Direction of north in degrees from +x, or null while it is unknown. */
  north: number | null
  location: { latitude: number; longitude: number } | null
}

export type StandardView = 'street' | 'corner' | 'top' | { elevation: number }

export type Mode = 'maquette' | 'visit'

export interface Display {
  furniture: boolean
  people: boolean
  /** The real neighbourhood, where the project has one. */
  surroundings: boolean
  labels: boolean
  /** What is above this storey is hidden, with its own roofs. The storeys below stay, paler. */
  storey: Id | null
  /** Extra height between storeys, in metres. */
  apart: number
  /** What lies beyond the plane is hidden. `angle` is in plan, `offset` runs along it from the centre of the building. */
  cut: { kind: 'vertical'; angle: number; offset: number } | { kind: 'horizontal'; height: number } | null
  /** Null means the neutral light, used and labelled while north or the place is unknown. */
  sun: { date: Date } | null
  selected: readonly Id[]
}

export interface Visitor {
  storey: Id | null
  room: Id | null
  /** In project axes, at floor level. */
  at: readonly [number, number, number]
  /** Direction of sight in plan, in degrees from +x. */
  heading: number
}

export interface Viewer {
  /** Replaces only the shapes given. A null shape is removed. */
  setShapes(shapes: ReadonlyMap<Id, Shape | null>): void
  setScene(scene: Scene): void
<<<<<<< ours
  /** The ground that the landscaper of src/ground made, or null for a flat one just below level 0,00. */
  setLand(land: Land | null): void
=======
  /** Null takes them away. `credit` is written on every image that shows them, as the licences of the maps ask. */
  setSurroundings(model: AroundModel | null, credit: string): void
>>>>>>> theirs
  setDisplay(change: Partial<Display>): void
  readonly display: Display
  goTo(view: StandardView, options?: { instant?: boolean }): void
  /** A framing that can be stored and given back. */
  camera(): SavedCamera
  setCamera(camera: SavedCamera, options?: { instant?: boolean }): void
  /** Smooth movement between outside and inside. `at` is in project axes. */
  enter(at: readonly [number, number, number], heading?: number): void
  leave(): void
  readonly mode: Mode
  /** From the movement pad, each between -1 and 1. */
  walk(forward: number, sideways: number): void
  on<K extends keyof ViewerEvents>(event: K, listener: (value: ViewerEvents[K]) => void): () => void
  /** Any size: large images are made in tiles. `soft` calculates soft light, with progress from 0 to 1. */
  image(options: { width: number; height: number; soft: boolean; progress?: (done: number) => void; signal?: AbortSignal }): Promise<Blob>
  /** `names` says what the elements are called in the file. */
  glb(names?: ReadonlyMap<Id, string>): Promise<Blob>
  /** Nothing is drawn while something else covers the whole picture. Images can still be made. */
  cover(isCovered: boolean): void
  /** For tests and for the speed panel. */
  stats(): { triangles: number; drawCalls: number; frameTime: number; textures: number; geometries: number }
  dispose(): void
}

export interface SavedCamera {
  position: readonly [number, number, number]
  target: readonly [number, number, number]
  /** Vertical field of view in degrees. */
  field: number
}

export interface ViewerEvents {
  select: Id | null
  mode: Mode
  visitor: Visitor
  /** The graphics context was lost and restored. */
  restored: void
}

/** Textures may come later, from a worker. */
export type TextureSource = (...asked: Parameters<TextureOf>) => Texture | Promise<Texture>

export type CreateViewer = (canvas: HTMLCanvasElement, options: { texture: TextureSource }) => Viewer
