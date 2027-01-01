import { FrontSide, NoToneMapping, PerspectiveCamera, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type WebGLRenderTarget } from 'three'
import { groundHit } from '../around/model/land'
import { createStand } from '../around/stand'
import { NEAREST } from '../around/stand/looks'
import type { Id } from '../core/types'
import { FAR } from '../ground/constants'
import { createBuilding } from './building'
import { ENTER_TIME, EYE_HEIGHT, FIELD, GROUND, LOWEST, VIEW_TIME } from './constants'
import { createCorners } from './corners'
import { along, axesOf, eyeOf, fit, fitFromGround, fromCamera, groundDepth, RAD, reshaped, STEEPEST, toCamera, type View } from './frame'
import { listen } from './gestures'
import { makeGlb } from './glb'
import { createGround } from './ground'
import { makeImage, type Tile } from './image'
import { createLabels } from './labels'
import { createLight } from './light'
import { createLooks } from './looks'
import type { Shared } from './materials'
import { createOrbit, type Spot2 } from './orbit'
import { createScenery } from './scenery'
<<<<<<< ours
import { firstHit, type Solid } from './solids'
=======
import { firstHit } from './solids'
import { stampOf } from './stamp'
>>>>>>> theirs
import { sunDirection, sunPosition } from './sun'
import type { CreateViewer, Display, Mode, Scene, StandardView, Viewer, ViewerEvents, Visitor } from './types'
import { createVisit, whereIs } from './visit'
import { createFloor } from './walk'

const MOST_RATIO = 2
const LEAST_RATIO = 1
/** Longer pictures than this, in milliseconds, make the next ones less fine while something moves. */
const SLOW = 24
/** Still for this long, the picture becomes sharp again. */
const STILL = 160
const EXPOSURE = { outside: 0.56, inside: 1.45 }
/** How fast the eyes get used to it, in milliseconds. */
const ADAPT = 260
/** One press of an arrow, as a part of the height of the picture. The camera goes where the arrow points, like a finger that pulls the other way. */
const KEY_TURN = 0.035
const KEY_TURNS: Record<string, Spot2> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
const KEY_ZOOMS: Record<string, number> = { '+': 1.2, '=': 1.2, '-': 1 / 1.2 }

export const createViewer: CreateViewer = (canvas, { texture }) => {
  const context = canvas.getContext('webgl2', { alpha: true, depth: true, antialias: true, stencil: true, powerPreference: 'high-performance' })
  if (!context) throw new Error('WebGL 2 is not available')
  const renderer = new WebGLRenderer({ canvas, context })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NoToneMapping
  renderer.info.autoReset = false
  const stop = new AbortController()
  const { signal } = stop

  const light = createLight(renderer)
  const corners = createCorners(renderer)
  const looks = createLooks(renderer, texture)
  const shared: Shared = { ...light.uniforms, ...looks.uniforms, ...corners.uniforms, uExposure: { value: EXPOSURE.outside }, uPixel: { value: new Vector2(1, 1) } }
  const building = createBuilding(shared, looks)
  const labels = createLabels(shared.uPixel)
  const scenery = createScenery(shared, building.world, building.casters)
<<<<<<< ours
  const ground = createGround(shared, building.world, building.casters, scenery.groundEnd)
  building.world.add(labels.mesh)
=======
  const stand = createStand(renderer, shared)
  building.world.add(labels.mesh, stand.shown)
  building.casters.add(stand.casting)
>>>>>>> theirs

  const camera = new PerspectiveCamera()
  camera.up.set(0, 0, 1)
  camera.matrixAutoUpdate = false
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  let scene: Scene = { storeys: [], finishes: [], rooms: [], north: null, location: null }
  let display: Display = { furniture: true, people: false, surroundings: true, labels: false, storey: null, apart: 0, cut: null, sun: null, selected: [] }
  let mode: Mode = 'maquette'
  let outside: View | null = null
  let framed = false
  let visitor: Visitor | null = null
  /** What the licences of the surroundings ask to write on an image. */
  let credit = ''

  // ---------------------------------------------------------------- events

  const listeners: { [K in keyof ViewerEvents]: Set<(value: ViewerEvents[K]) => void> } = {
    select: new Set(), mode: new Set(), visitor: new Set(), restored: new Set(),
  }
  const emit = <K extends keyof ViewerEvents>(event: K, value: ViewerEvents[K]) => {
    for (const listener of listeners[event]) listener(value)
  }

  // ---------------------------------------------------------------- sight

  const everything = function* () {
    yield* building.solids.values()
    yield* ground.solids
  }
  const sightOf = (eye: Vector3, direction: Vector3, furniture = true) => {
    const [ofBuilding, ofGround] = [building.sight(eye, direction, furniture), ground.sight(eye, direction)]
    return (solid: Solid) => (building.solids.has(solid.id) ? ofBuilding(solid) : ofGround)
  }

  const size = () => ({ width: canvas.clientWidth || 1, height: canvas.clientHeight || 1 })
  const aspect = () => size().width / size().height

  /** What a finger touches, or null when it is the sky. */
  function touched(at: Spot2): { id: Id | null; point: Vector3; normal: Vector3 } | null {
    const view = currentView()
    const eye = new Vector3(...eyeOf(view))
    const { width, height } = size()
    const { forward, right, up } = axesOf(view)
    const tall = Math.tan((view.field / 2) * RAD)
    const direction = new Vector3(...along(along(forward, right, ((2 * at[0]) / width - 1) * tall * aspect()), up, (1 - (2 * at[1]) / height) * tall)).normalize()
<<<<<<< ours
    const hit = firstHit(everything(), eye, direction, { sight: sightOf(eye, direction) })
    if (hit && !building.solids.has(hit.id)) return { ...hit, id: null }
    const far = direction.z < 0 && !ground.land ? (GROUND - eye.z) / direction.z : Infinity
=======
    const hit = firstHit(building.solids.values(), eye, direction, { sight: building.sight(eye, direction) })
    const far = stand.isShown() ? groundHit(stand.ground, eyeOf(view), direction.toArray(), building.reach() * 10) ?? Infinity : direction.z < 0 ? (GROUND - eye.z) / direction.z : Infinity
>>>>>>> theirs
    if (hit && hit.distance < far) return hit
    return far < building.reach() * 10 ? { id: null, point: eye.addScaledVector(direction, far), normal: new Vector3(0, 0, 1) } : null
  }

  const orbit = createOrbit(
    {
      size, centre: building.centre, reach: building.reach,
      whole: () => Math.max(building.reach(), plot() / 2),
      land: ground.heightAt,
      lowest: () => (ground.land ? Math.min(ground.land.foot.low, ground.land.dug?.from[2] ?? Infinity, ...building.corners().map(([, , z]) => z)) : GROUND),
      under: (at) => touched(at)?.point.toArray() ?? null,
      open(from, direction, far) {
        const [origin, way] = [new Vector3(...from), new Vector3(...direction)]
        return firstHit(everything(), origin, way, { far, side: FrontSide, sight: sightOf(origin, way) })?.distance ?? far
      },
      calm: () => reduced.matches,
      ground: (x, y) => (stand.isShown() ? stand.ground(x, y) : 0), isWide: stand.isShown,
    },
    () => wake(true),
  )
<<<<<<< ours
  const floor = createFloor(() => building.solids.values(), () => ground.solids)
=======
  const floor = createFloor(() => building.solids.values(), stand)
>>>>>>> theirs
  const visit = createVisit(floor, () => wake(true))
  const currentView = () => (mode === 'visit' && !orbit.flying ? visit.view() : orbit.view)

  // ---------------------------------------------------------------- pictures

  let asked = 0
  let lost = false
  let busy = false
  let covered = false
  let ratio = 1
  let movingRatio = MOST_RATIO
  let frameTime = 0
  let slowFrames = 0
  let last = 0
  let stillTimer = 0
  let moving = false
  let calls = 0
  let triangles = 0

  function wake(moves = false) {
    if (moves) moving = true
    if (!asked && !lost && !busy && !covered) asked = requestAnimationFrame(frame)
  }

  const fullRatio = () => Math.min(devicePixelRatio || 1, MOST_RATIO)

  function resize(wanted: number) {
    const { width, height } = size()
    const [w, h] = [Math.floor(width * wanted), Math.floor(height * wanted)]
    ratio = wanted
    if (canvas.width === w && canvas.height === h) return
    renderer.setPixelRatio(1)
    renderer.setSize(w, h, false)
  }

  function aim(view: View, shape: number) {
    const eye = eyeOf(view)
    const { forward, right, up } = axesOf(view)
    camera.matrix.makeBasis(new Vector3(...right), new Vector3(...up), new Vector3(...forward).negate()).setPosition(...eye)
    camera.matrixWorldNeedsUpdate = true
    camera.fov = view.field
    camera.aspect = shape
    const reach = building.reach()
    const away = new Vector3(...eye).distanceTo(new Vector3(...building.centre()))
<<<<<<< ours
    // The land comes nearer than the building. What is seen of it lies further than half the height of the eye above it.
    const earth = ground.land ? (eye[2] - ground.heightAt(eye[0], eye[1])) / 2 : groundDepth(view)
    const clear = Math.min(away - reach * 1.6 - display.apart * scene.storeys.length - building.raised, earth)
    camera.near = mode === 'visit' ? 0.04 : Math.max(0.08, clear * 0.8)
    camera.far = away + Math.max(reach * 16, ground.land ? 2 * FAR : 0)
=======
    camera.near = mode === 'visit' ? 0.04 : Math.max(0.08, (away - reach * 1.6 - display.apart * scene.storeys.length) * 0.8)
    camera.far = away + reach * 16
    if (stand.isShown()) {
      // Seen straight, a façade keeps what is before it out of the picture, as on a drawing.
      if (mode !== 'visit' && view.field !== FIELD.facade) camera.near = Math.max(NEAREST, away * 0.02)
      camera.far = Math.max(camera.far, stand.farFrom(eye))
    }
>>>>>>> theirs
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  /** Where the labels are on the screen, without those behind a wall. */
  function placeLabels(now: number, instant: boolean): boolean {
    labels.mesh.visible = display.labels && mode === 'maquette' && scene.rooms.length > 0
    if (!labels.mesh.visible) return false
    const eye = new Vector3(...eyeOf(currentView()))
    const { width, height } = size()
    const direction = new Vector3()
    const spot = new Vector3()
    return labels.layout(now, instant, (room) => building.liftOf(room.storey, room.at), (at) => {
      spot.set(...at).project(camera)
      if (spot.z > 1 || Math.abs(spot.x) > 1.1 || Math.abs(spot.y) > 1.1) return null
      direction.set(...at).sub(eye)
      const far = direction.length()
      direction.divideScalar(far)
      if (firstHit(everything(), eye, direction, { far: far - 0.02, sight: sightOf(eye, direction, false) })) return null
      return [((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height]
    })
  }

  /** What stands between the eye and the building goes down. During a visit everything stands. */
  const hero = () => ({ centre: building.centre(), reach: building.reach() })
  const clearView = (now: number, view: View) => stand.clearView(now, mode === 'visit' ? null : { eye: eyeOf(view), hero: hero() })

  function draw(now: number): boolean {
    const { width, height } = size()
    aim(currentView(), width / height)
    if (display.labels) labels.sharpen(Math.ceil(fullRatio()))
    const fading = placeLabels(now, reduced.matches)
    shared.uPixel.value.set(2 / width, 2 / height)
    renderer.info.reset()
    const pace = moving ? 'moving' : 'still'
    const more = [light.update(building.casters, shadowCorners(), pace, stand.foreground(hero())), stand.update(building.casters, pace)].includes(true)
    corners.measure(building.casters, camera, canvas.width, canvas.height)
    renderer.render(building.world, camera)
    calls = renderer.info.render.calls
    triangles = renderer.info.render.triangles
    return fading || more
  }

  /** The part of the sky above the visitor that no roof hides. The eyes get used to it. */
  function openness(): number {
    const eye = new Vector3(...eyeOf(currentView()))
    const ways = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => new Vector3(x, y, 1).normalize())
    return ways.filter((way) => !firstHit(building.solids.values(), eye, way, { index: 'body' })).length / ways.length
  }

  const shadowCorners = () => [...building.corners(true), ...ground.corners()]

  function frame(now: number) {
    asked = 0
    const wasMoving = moving
    moving = false
    clearTimeout(stillTimer)
    let more = building.step(now)
    if (more) light.stale()
    more = orbit.step(now) || more
    if (mode === 'visit' && !orbit.flying) {
      more = visit.step(now) || more
      tellVisitor()
    }
    more = clearView(reduced.matches ? Infinity : now, currentView()) || more
    const exposure = mode === 'visit' ? EXPOSURE.inside + (EXPOSURE.outside - EXPOSURE.inside) * openness() : EXPOSURE.outside
    const gap = exposure - shared.uExposure.value
    shared.uExposure.value = Math.abs(gap) < 0.004 || reduced.matches ? exposure : shared.uExposure.value + gap * (1 - Math.exp(-(last > 0 ? now - last : 16) / ADAPT))
    if (shared.uExposure.value !== exposure) more = true

    const inMotion = more || wasMoving
    if (inMotion && last > 0) {
      frameTime += (now - last - frameTime) * 0.2
      slowFrames = now - last > SLOW ? slowFrames + 1 : 0
      if (slowFrames > 6) {
        movingRatio = Math.max(LEAST_RATIO, Math.min(movingRatio, fullRatio()) * 0.8)
        slowFrames = 0
      }
    }
    last = inMotion ? now : 0
    moving = inMotion
    resize(inMotion ? Math.min(movingRatio, fullRatio()) : fullRatio())
    const unfinished = draw(now)
    moving = false
    if (more) wake(true)
    else if (inMotion || ratio !== fullRatio()) stillTimer = window.setTimeout(wake, STILL)
    else if (unfinished) wake()
    prepareSoon()
  }

  /** Finishes are computed one at a time, between two pictures. */
  let preparing = 0
  function prepareSoon(wait = 20) {
    if (preparing || lost) return
    preparing = window.setTimeout(async () => {
      const later = moving || asked !== 0
      if (!later && await looks.prepare()) wake()
      preparing = 0
      if (later) prepareSoon(120)
    }, wait)
  }

  // ---------------------------------------------------------------- views

  function standard(view: StandardView, shape = aspect()): View {
    const visible = building.corners()
    const points = visible.length > 0 ? visible : [building.centre()]
    if (view === 'top') return fit(points, Math.PI / 2, -STEEPEST, FIELD.maquette, shape)
    // The bottom of a plan is taken as the front, as architects usually draw it.
<<<<<<< ours
    if (view === 'corner') return fit(points, 122 * RAD, -27 * RAD, FIELD.maquette, shape)
    if (view === 'street') return fitFromGround(points, 108 * RAD, (x, y) => ground.heightAt(x, y) + EYE_HEIGHT, FIELD.street, shape)
    // A façade is seen straight on, or over the land that would hide it.
    for (let down = 0; ; down -= 2 * RAD) {
      const facade = fit(points, view.elevation * RAD, down, FIELD.facade, shape)
      const [x, y, z] = eyeOf(facade)
      if (z > ground.heightAt(x, y) + LOWEST || down < -STEEPEST / 2) return facade
    }
=======
    if (view === 'corner') return orbit.above(fit(points, 122 * RAD, -27 * RAD, FIELD.maquette, shape))
    if (view === 'street') {
      const level = fitFromGround(points, 108 * RAD, EYE_HEIGHT, FIELD.street, shape)
      const [x, y] = eyeOf(level)
      return stand.isShown() ? fitFromGround(points, 108 * RAD, EYE_HEIGHT + stand.ground(x, y), FIELD.street, shape) : level
    }
    return fit(points, view.elevation * RAD, 0, FIELD.facade, shape)
>>>>>>> theirs
  }

  /** A visitor looks at rooms, not at what is being changed. */
  const markSelected = () => building.choose(mode === 'visit' ? [] : display.selected)

  const visitDisplay = (): Display => (mode === 'visit' ? { ...display, storey: null, apart: 0, cut: null } : display)

  /** How far the land goes that the architect drew. */
  const plot = () => {
    const [x, y] = building.centre()
    return ground.land?.beyond ? Math.max(...ground.land.outline.outer.map(([px, py]) => Math.hypot(px - x, py - y))) : 0
  }

  function layGround() {
    scenery.layGround(building.centre(), building.reach(), ground.land ? plot() : null)
    ground.arrange(visitDisplay(), scene.storeys, building.centre())
  }

  function show() {
    if (building.show(visitDisplay(), performance.now(), reduced.matches)) moving = true
    ground.arrange(visitDisplay(), scene.storeys, building.centre())
    light.stale()
    wake()
  }

  function setMode(next: Mode) {
    if (mode === next) return
    mode = next
    markSelected()
    show()
    emit('mode', mode)
  }

  /** The standard view in use, until a hand moves the camera. It keeps the whole building in the picture. */
  let standing: StandardView | null = null
  function fitAgain(instant: boolean) {
    if (standing && mode === 'maquette') orbit.go(standard(standing), instant)
    wake()
  }

  function leaveTo(view: View, instant: boolean) {
    standing = null
    if (mode === 'visit') {
      const from = currentView()
      setMode('maquette')
      visitor = null
      orbit.go(from, true)
    }
    framed = true
    orbit.go(view, instant)
  }

  function tellVisitor() {
    const { storey, room } = whereIs(scene, visit.at)
    const next: Visitor = { storey, room, at: visit.at, heading: visit.heading }
    if (visitor && visitor.at === next.at && visitor.heading === next.heading && visitor.room === room && visitor.storey === storey) return
    visitor = next
    emit('visitor', next)
  }

  function select(id: Id | null) {
    const before = display.selected
    if (id === null ? before.length === 0 : before.length === 1 && before[0] === id) return
    display = { ...display, selected: id === null ? [] : [id] }
    markSelected()
    wake()
    emit('select', id)
  }

  // ---------------------------------------------------------------- hands

  const perPixel = () => (FIELD.visit * RAD) / size().height
  let restored: View | null = null
  const unlisten = listen(canvas, {
    press() {
      restored = orbit.view
      if (mode === 'visit') {
        if (orbit.flying) orbit.stop()
        visit.rest()
      } else orbit.stop()
      wake()
    },
    beginTurn() {
      standing = null
      if (mode === 'maquette') orbit.beginTurn()
    },
    turn([dx, dy], free) {
      if (mode === 'maquette') return orbit.turn([dx, dy])
      // A finger pulls the picture. A locked mouse points where to look.
      const by = free ? -0.0022 : perPixel()
      visit.look(dx * by, dy * by)
    },
    hold(at) {
      standing = null
      if (mode === 'maquette') orbit.hold(at)
    },
    carry: (at, scale) => mode === 'maquette' && orbit.carry(at, scale),
    letGo(turn, slide) {
      if (mode === 'maquette') orbit.letGo(turn, slide)
      else if (!reduced.matches) visit.letGo([turn[0] * perPixel(), turn[1] * perPixel()])
    },
    undo: () => mode === 'maquette' && restored && orbit.go(restored, true),
    wheel(at, factor) {
      standing = null
      if (mode === 'maquette') orbit.wheel(at, factor)
    },
    tap(at) {
      const hit = touched(at)
      if (mode === 'maquette') return select(hit?.id ?? null)
      const height = hit && hit.normal.z > 0.7 ? floor.floorAt(hit.point.x, hit.point.y, hit.point.z, 0.06) : null
      if (hit && height !== null) visit.goTo([hit.point.x, hit.point.y, height])
    },
    twice(at) {
      const hit = touched(at)
      standing = null
      if (mode === 'maquette' && hit) orbit.centreOn(hit.point.toArray())
    },
    locks: () => mode === 'visit',
  })

  const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  window.addEventListener('keydown', (event) => {
    if (mode === 'visit' && !typing(event.target) && visit.key(event, true)) event.preventDefault()
  }, { signal })
  canvas.addEventListener('keydown', (event) => {
    if (mode === 'visit' || event.ctrlKey || event.metaKey || event.altKey) return
    const { width, height } = size()
    const turn = KEY_TURNS[event.key]
    const zoom = KEY_ZOOMS[event.key]
    if (!turn && !zoom) return
    event.preventDefault()
    standing = null
    if (zoom) return orbit.wheel([width / 2, height / 2], zoom)
    orbit.stop()
    orbit.beginTurn()
    orbit.turn([turn![0] * KEY_TURN * height, turn![1] * KEY_TURN * height])
  }, { signal })
  window.addEventListener('keyup', (event) => void visit.key(event, false), { signal })
  window.addEventListener('blur', () => visit.releaseKeys(), { signal })

  // ---------------------------------------------------------------- surroundings of the canvas

  /** The proportions of the picture of the maquette, and the last view that was not made by changing them. */
  let proportions = aspect()
  let chosen = { view: orbit.view, proportions }
  let adapted: View | null = null
  const watcher = new ResizeObserver(() => {
    const next = aspect()
    // A visit has the whole window for itself, and gives it back.
    if (mode === 'visit' || canvas.clientWidth === 0 || next === proportions) return wake()
    const points = building.corners()
    if (!standing && points.length > 0) {
      if (orbit.goal !== adapted) chosen = { view: orbit.goal, proportions }
      adapted = reshaped(chosen.view, points, chosen.proportions, next)
      orbit.go(adapted, !orbit.flying)
    }
    proportions = next
    fitAgain(true)
  })
  watcher.observe(canvas)
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    cancelAnimationFrame(asked)
    asked = 0
  }, { signal })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    looks.restore()
    light.stale()
    wake()
    emit('restored', undefined)
  }, { signal })

  /** A view made for a picture of the proportion `shape`, with more around it when the image has another one. */
  function drawTile(view: View, shape: number, target: WebGLRenderTarget, tile: Tile, sample: number | null, full: { width: number; height: number }) {
    const wider = Math.max(1, shape / (full.width / full.height))
    aim({ ...view, field: (2 * Math.atan(Math.tan((view.field / 2) * RAD) * wider)) / RAD }, full.width / full.height)
    const css = size().height * wider
    if (sample !== null) for (const each of [light, stand]) each.sample(sample)
    light.update(building.casters, shadowCorners(), 'whole', stand.foreground(hero()))
    stand.update(building.casters, 'whole')
    // Each sample looks from a slightly different place in the pixel, which makes the edges smooth.
    const [dx, dy] = sample === null ? [0, 0] : [((sample * 0.7549) % 1) - 0.5, ((sample * 0.5698) % 1) - 0.5]
    camera.setViewOffset(full.width, full.height, tile.x + dx, tile.y + dy, tile.width, tile.height)
    shared.uPixel.value.set((2 * full.height) / css / tile.width, (2 * full.height) / css / tile.height)
    corners.measure(building.casters, camera, tile.width, tile.height, sample === null ? 0 : sample * 0.7549)
    renderer.setRenderTarget(target)
    renderer.render(building.world, camera)
    camera.clearViewOffset()
  }

  const viewer: Viewer = {
    setShapes(shapes) {
      building.setShapes(shapes)
<<<<<<< ours
      layGround()
      light.stale()
=======
      scenery.layGround(building.centre(), building.reach())
      for (const each of [light, stand]) each.stale()
>>>>>>> theirs
      if (!framed && building.corners().length > 0) {
        framed = true
        standing = 'corner'
        fitAgain(true)
      }
      wake()
    },
    setLand(land) {
      ground.setLand(land)
      building.setFoot(land?.foot ?? null)
      layGround()
      light.stale()
      fitAgain(true)
      if (mode === 'maquette') {
        const over = orbit.overLand(orbit.view)
        if (!orbit.flying && over !== orbit.view) orbit.go(over, true)
      } else if (floor.stand(...visit.at) === null) visit.start(visit.at, visit.heading)
    },
    setScene(next) {
      scene = next
      building.setScene(next)
      layGround()
      labels.setRooms(next.rooms)
      viewer.setDisplay({})
      light.stale()
      wake()
    },
    setSurroundings(model, text) {
      credit = text
      stand.setModel(model)
      scenery.show(!stand.isShown())
      light.stale()
      fitAgain(true)
    },
    setDisplay(change) {
      const before = display
      display = { ...display, ...change }
      if (display.selected !== before.selected) markSelected()
      const { north, location } = scene
      const known = display.sun !== null && north !== null && location !== null
      const to = known ? sunDirection(sunPosition(display.sun!.date, location.latitude, location.longitude), north) : null
      for (const each of [light, stand]) each.setSun(to)
      if (display.storey !== before.storey || display.apart !== before.apart || display.cut !== before.cut || display.furniture !== before.furniture || display.people !== before.people) show()
      if (display.apart !== before.apart) fitAgain(false)
      if (display.surroundings !== before.surroundings) {
        stand.show(display.surroundings)
        scenery.show(!stand.isShown())
        light.stale()
        fitAgain(false)
      }
      wake()
    },
    get display() { return display },
    goTo(view, options) {
      leaveTo(standard(view), options?.instant ?? false)
      standing = view
    },
    camera: () => toCamera(currentView()),
    setCamera(saved, options) {
      leaveTo(orbit.overLand(fromCamera(saved)), options?.instant ?? false)
    },
    enter(at, heading) {
      const from = currentView()
      const first = mode === 'maquette'
      if (first) outside = orbit.goal
      standing = null
      visit.start(at, heading)
      setMode('visit')
      orbit.go(from, true)
      orbit.go(visit.view(), false, first ? ENTER_TIME : VIEW_TIME)
      tellVisitor()
    },
    leave() {
      if (mode === 'visit') leaveTo(outside ?? standard('corner'), false)
    },
    get mode() { return mode },
    walk: (forward, sideways) => visit.walk(forward, sideways),
    on(event, listener) {
      listeners[event].add(listener)
      return () => listeners[event].delete(listener)
    },
    async image({ width, height, soft, progress, signal: cancel }) {
      if (busy) throw new Error('Une image est déjà en cours de calcul.')
      busy = true
      cancelAnimationFrame(asked)
      asked = 0
      try {
        while (await looks.prepare());
        building.step(Infinity)
        if (display.labels) labels.sharpen(Math.min(4, Math.max(1, Math.ceil(height / size().height))))
        // The view can be moved during the calculation, the image keeps this one.
        // A standard view is framed again for the proportions of the image.
        const shape = standing ? width / height : aspect()
        const view = standing ? standard(standing, shape) : currentView()
        aim(view, aspect())
        clearView(Infinity, view)
        placeLabels(performance.now(), true)
        const order = { width, height, soft, ...(credit && stand.isShown() && { stamp: stampOf(credit, width, height) }), ...(progress && { progress }), ...(cancel && { signal: cancel }) }
        return await makeImage({ renderer, draw: (target, tile, sample) => drawTile(view, shape, target, tile, sample, { width, height }) }, order)
      } finally {
        busy = false
        for (const each of [light, stand]) {
          each.sample(null)
          each.stale()
        }
        wake()
      }
    },
    cover(isCovered) {
      covered = isCovered
      if (!covered) return wake()
      cancelAnimationFrame(asked)
      asked = 0
    },
<<<<<<< ours
    glb: (names = new Map()) => makeGlb([...building.solids.values()].map((solid) => solid.shape), names, scene, texture, ground.land),
=======
    glb: (names = new Map()) => makeGlb([...building.solids.values()].flatMap(({ shape }) => (shape.isPerson && !display.people ? [] : shape)), names, scene, texture),
>>>>>>> theirs
    stats: () => ({ triangles, drawCalls: calls, frameTime, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }),
    dispose() {
      stop.abort()
      unlisten()
      watcher.disconnect()
      cancelAnimationFrame(asked)
      clearTimeout(stillTimer)
      clearTimeout(preparing)
      lost = true
      building.dispose()
      labels.dispose()
      looks.dispose()
      light.dispose()
      corners.dispose()
      scenery.dispose()
<<<<<<< ours
      ground.dispose()
=======
      stand.dispose()
>>>>>>> theirs
      // Another viewer on this canvas gets the same context, and expects it as new.
      const gl = renderer.getContext()
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      renderer.dispose()
    },
  }
  return viewer
}

