import type { Id, Point } from '../core/types'
import { find as entryOf } from '../core/values'
import { heightOfLand } from '../ground/at'
import type { Shape } from '../shapes'
import type { Display, Mode, SavedCamera, Scene, StandardView, Viewer, Visitor } from '../view/types'
import type { Desk } from './desk'
import { boxOf, extentOf, frameOf, joined, type Box } from './framing'
import type { SavedView } from './keep'
import { MissingPart, needed } from './missing'
import { sceneOf } from './scene'
import type { Selection } from './selection'
import { createStore, type Store } from './store'
import { awayFrom, groundOf, placeOn, standsOf, startOn, type Stand } from './visit/start'

export interface StageState {
  display: Display
  mode: Mode
  visitor: Visitor | null
  /** `failed` when this device cannot show 3D, or no longer does, `missing` when the file that shows it did not come. */
  picture: 'waiting' | 'shown' | 'failed' | 'missing'
  /** Counts the canvases: one that failed never works again. */
  attempt: number
  /** Around the building as far as one can see it, or null while nothing has a volume. */
  extent: Box | null
  /** Whether there is a floor to stand on. */
  canVisit: boolean
}

export type ImageOrder = Pick<Parameters<Viewer['image']>[0], 'width' | 'height' | 'soft'> & { signal: AbortSignal }

/** The 3D view, and what is displayed in it. */
export interface Stage {
  state: Store<StageState>
  mount(canvas: HTMLCanvasElement | null): void
  retry(): void
  show(change: Partial<Display>): void
  goTo(view: StandardView): void
  /** What the view is now, to be saved. */
  view(): Pick<SavedView, 'camera' | 'display'> | null
  recall(view: Pick<SavedView, 'camera' | 'display'>, options?: { instant?: boolean }): void
  /** Brings some elements in front of the eyes. */
  find(ids: readonly Id[]): void
  /** Why the volume of an element is incomplete, in French. */
  incomplete(id: Id): string[]
  allIncomplete(): Id[]
  /** Tells what was touched in the picture. One listens, or nobody. */
  onTouch(listener: ((id: Id | null) => void) | null): void
  /**
   * Without a storey, the visit starts on the ground floor. Without a place, it starts where the architect chose for the storey. Else behind
   * the front door, or for who comes from another storey in the room under or over.
   */
  enter(storey: Id | null, at?: Point): void
  leave(): void
  /** Gives the viewer, now when there is one and again after each retry, to a part that shows something of its own in it. */
  onViewer(listener: (viewer: Viewer) => void): () => void
  /** The picture is not drawn while the drawings are in front of it. */
  cover(isCovered: boolean): void
  walk(forward: number, sideways: number): void
  /** The view on the screen as an image. */
  image: Viewer['image']
  /** Standard and saved views of the whole building, whatever is on the screen, which is then put back. */
  pictures(views: ReadonlyArray<StandardView | SavedView>, order: ImageOrder, progress: (share: number) => void): Promise<Blob[]>
  /** `names` says what the elements are called in the file. */
  glb(names: ReadonlyMap<Id, string>): Promise<Blob>
  size(): { width: number; height: number }
  dispose(): void
}

/** The graphics card is often given back at once. After this time, in milliseconds, it probably is not. */
const PATIENCE = 4000

const START: Display = { furniture: true, people: false, surroundings: true, labels: false, storey: null, apart: 0, cut: null, sun: null, selected: [] }

/** Views saved before there were people and surroundings say nothing of them. */
const displayOf = (display: SavedView['display']): Omit<Display, 'selected'> => ({ people: START.people, surroundings: START.surroundings, ...display })

export function createStage(desk: Desk, selection: Selection): Stage {
  const state = createStore<StageState>({ display: START, mode: 'maquette', visitor: null, picture: 'waiting', attempt: 0, extent: null, canVisit: false })
  const shapes = new Map<Id, Shape>()
  const boxes = new Map<Id, Box>()
  let stands: Stand[] = []
  let canvas: HTMLCanvasElement | null = null
  let viewer: Viewer | null = null
  let isCovered = false
  /** The volumes of the project are made, even when there are none. */
  let isMade = false
  /** The camera has not found the building yet: nothing had a volume, or it was drawn while something covered it. */
  let isLooking = true
  let { land } = desk.state.get()
  let scene: Scene | null = null
  let sent = ''
  let touched: ((id: Id | null) => void) | null = null
  const watchers = new Set<(viewer: Viewer) => void>()
  let losing = 0
  let isGone = false

  /** The viewer writes every label again for a new scene, so it only gets one that differs. */
  function sendScene() {
    const { project, rooms } = desk.state.get()
    scene = sceneOf(project, rooms)
    const now = JSON.stringify(scene)
    if (now !== sent) viewer?.setScene(scene)
    sent = now
  }

  selection.state.subscribe(() => show({ selected: selection.state.get().ids }))

  // A storey that an undo took away is no longer shown alone.
  desk.state.subscribe(() => {
    const { storey } = state.get().display
    if (storey !== null && !entryOf(desk.state.get().project.storeys, storey)) show({ storey: null })
  })

  desk.onShapes((made) => {
    for (const [id, shape] of made) {
      if (shape) shapes.set(id, shape)
      else shapes.delete(id)
      const box = shape && boxOf(shape)
      if (box) boxes.set(id, box)
      else boxes.delete(id)
    }
    isMade = true
    sendScene()
    viewer?.setShapes(made)
    look()
    measure()
    announce()
  })

  desk.state.subscribe(() => {
    if (desk.state.get().land === land) return
    land = desk.state.get().land
    viewer?.setLand(land)
    if (isMade) measure()
  })

  /** Where there is something to see, and where one can stand. People are no part of the building. */
  function measure() {
    const own = [...boxes].filter(([id]) => !shapes.get(id)!.isPerson)
    const volumes = new Map(own.filter(([id]) => shapes.get(id)!.pieces.length > 0))
    // Flat outlines that wait for a height are no building yet.
    const extent = volumes.size > 0 ? extentOf(own.map(([, box]) => box), land?.foot.low ?? null) : null
    stands = standsOf(desk.state.get().project, scene!, volumes, (at) => (land ? heightOfLand(land, at) : 0))
    state.set({ extent, canVisit: extent !== null && stands.length > 0 })
  }

  /** Shows the whole building, as long as it grows out of sight. */
  function look() {
    if (!viewer || !isLooking || shapes.size === 0) return
    viewer.goTo('corner', { instant: true })
    if (!isCovered) isLooking = false
  }

  /** Says that the building is visible, once its first picture is drawn. */
  function announce() {
    if (!viewer || !isMade || state.get().picture === 'shown') return
    requestAnimationFrame(() => requestAnimationFrame(() => state.set({ picture: 'shown' })))
  }

  function show(change: Partial<Display>) {
    const display = { ...state.get().display, ...change }
    state.set({ display })
    viewer?.setDisplay(change)
  }

  async function start() {
    state.set({ picture: 'waiting' })
    try {
      const { createViewer } = await needed(() => import('../view'))
      if (isGone) return
      viewer = createViewer(canvas!, { texture: (finish, pixels) => desk.ask('texture', { finish: { pattern: finish.pattern, colour: finish.colour }, pixels }) })
    } catch (error) {
      return state.set({ picture: error instanceof MissingPart ? 'missing' : 'failed' })
    }
    viewer.on('select', (selected) => {
      selection.select(selected === null ? [] : [selected])
      touched?.(selected)
    })
    viewer.on('mode', (mode) => state.set({ mode, ...(mode === 'maquette' && { visitor: null }) }))
    viewer.on('visitor', (visitor) => state.set({ visitor }))
    viewer.on('restored', () => {
      clearTimeout(losing)
      announce()
    })
    viewer.cover(isCovered)
    viewer.setDisplay(state.get().display)
    viewer.setLand(land)
    for (const watcher of watchers) watcher(viewer)
    if (!isMade) return
    sent = ''
    sendScene()
    viewer.setShapes(shapes)
    look()
    announce()
  }

  function cover(next: boolean) {
    isCovered = next
    viewer?.cover(next)
    look()
  }

  const ready = () => {
    if (!viewer) throw new Error('The 3D view is not ready')
    return viewer
  }

  return {
    state, show,
    mount(next) {
      if (!next) return
      canvas = next
      canvas.addEventListener('webglcontextlost', () => {
        losing = window.setTimeout(() => { if (canvas === next) state.set({ picture: 'failed' }) }, PATIENCE)
      })
      void start()
    },
    retry() {
      // A browser may remember that it could not have a file, for as long as the page is open.
      if (state.get().picture === 'missing' && navigator.onLine) return location.reload()
      viewer?.dispose()
      viewer = null
      state.set({ attempt: state.get().attempt + 1, mode: 'maquette', visitor: null })
    },
    goTo: (view) => viewer?.goTo(view),
    view() {
      if (!viewer) return null
      const { selected: _, ...display } = state.get().display
      return { camera: viewer.camera(), display }
    },
    recall({ camera, display }, options) {
      show(displayOf(display))
      viewer?.setCamera(camera, options)
    },
    find(ids) {
      const { project } = desk.state.get()
      const found = ids.filter((id) => boxes.has(id))
      const [first] = found
      const element = first === undefined ? undefined : project.elements[first]
      const around = joined(found.map((id) => boxes.get(id)!))
      if (!first || !element || !around) return
      // What stands inside is seen from above, once the storeys above it are taken away.
      const holder = element.type === 'opening' ? project.elements[element.wall] : element
      const isOutside = (holder?.type === 'wall' && holder.external) || ['roof', 'railing', 'pillar'].includes(element.type)
      const storeys = new Set(found.map((id) => project.elements[id]?.storey))
      show({ cut: null, apart: 0, storey: isOutside || storeys.size > 1 ? null : element.storey, ...(found.some((id) => shapes.get(id)?.isPerson) && { people: true }) })
      const camera: SavedCamera = frameOf(around, state.get().extent ?? around, isOutside)
      viewer?.setCamera(camera)
    },
    incomplete: (id) => shapes.get(id)?.incomplete ?? [],
    allIncomplete: () => [...shapes.values()].flatMap(({ id, incomplete }) => (incomplete.length > 0 ? [id] : [])),
    onTouch(listener) { touched = listener },
    enter(storey, at) {
      const floor = storey ?? (scene && groundOf(scene, stands))
      if (floor === null) return
      const { project } = desk.state.get()
      const { visitor } = state.get()
      const from = at ?? (visitor && storey !== null ? [visitor.at[0], visitor.at[1]] as const : undefined)
      const start = at ? { at: placeOn(stands, floor, at) } : startOn(project, stands, boxes, floor, from)
      if (!start?.at) return
      const people = Object.values(project.elements).flatMap((element) => (element.storey === floor && element.type === 'item' && shapes.get(element.id)?.isPerson ? [element.at] : []))
      // A place that was chosen, or touched on the plan, stays where it is.
      const isKept = 'towards' in start || (from && start.at[0] === from[0] && start.at[1] === from[1])
      // The building has its place before one goes in, so that one comes out in front of it.
      cover(false)
      viewer?.enter(isKept ? start.at : awayFrom(people, stands, start.at), 'towards' in start ? start.towards : undefined)
    },
    leave: () => viewer?.leave(),
    onViewer(listener) {
      watchers.add(listener)
      if (viewer) listener(viewer)
      return () => watchers.delete(listener)
    },
    cover,
    walk: (forward, sideways) => viewer?.walk(forward, sideways),
    image: (options) => ready().image(options),
    async pictures(views, order, progress) {
      const before = { ...ready().camera() }
      const { display } = state.get()
      const { people } = display
      const images: Blob[] = []
      try {
        for (const [i, view] of views.entries()) {
          show({ storey: null, apart: 0, cut: null, sun: null, selected: [], labels: false, furniture: true, people })
          if (typeof view === 'object' && 'camera' in view) {
            show(displayOf(view.display))
            ready().setCamera(view.camera, { instant: true })
          } else ready().goTo(view, { instant: true })
          images.push(await ready().image({ ...order, progress: (share) => progress((i + share) / views.length) }))
        }
      } finally {
        show(display)
        ready().setCamera(before, { instant: true })
      }
      return images
    },
    glb: (names) => ready().glb(names),
    size: () => ({ width: canvas?.clientWidth || 1, height: canvas?.clientHeight || 1 }),
    dispose() {
      isGone = true
      clearTimeout(losing)
      viewer?.dispose()
      viewer = null
      // A device shows few pictures at the same time. This one is given back at once.
      const old = canvas
      canvas = null
      old?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
