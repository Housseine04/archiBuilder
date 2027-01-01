import { BufferAttribute, BufferGeometry, Group, Mesh, PlaneGeometry, Scene as World, Vector3, type Material } from 'three'
import type { Finish, Id } from '../core/types'
import { groupBy } from '../core/values'
import type { Land } from '../ground/types'
import type { Shape } from '../shapes/types'
import { createBatch, linesGeometry, type Batch } from './batch'
import { CLEAR_OF_EARTH, GROUND, MUTED, STOREY_TIME } from './constants'
import { skinOf } from './crease'
import { planeOf, type Spot3 } from './frame'
import type { Looks } from './looks'
import { capMaterial, layCap, setCut, storeyMaterials, type Shared, type StoreyMaterials } from './materials'
import { KINDS, paintShape, type Kind } from './paint'
import { createSolid, sightPast, type Sight, type Solid } from './solids'
import type { Display, Scene } from './types'

interface Part {
  batch: Batch
  meshes: { faces: Mesh; caster?: Mesh; lines?: Mesh; backs?: Mesh; fronts?: Mesh; cap?: Mesh }
}

/** A storey, or the roofs of a storey, which can be taken off to look inside. */
interface Floor {
  storey: Id
  roofs: boolean
  shown: Group
  casting: Group
  materials: StoreyMaterials
  parts: Partial<Record<Kind, Part>>
  goal: number
  /** The cut faces of the storeys are filled one after the other, because they share one count. */
  order: number
}

<<<<<<< ours
=======
const UP = new Vector3(0, 0, 1)

type Shown = Pick<Display, 'storey' | 'apart' | 'cut' | 'furniture' | 'people'>

/** What is closed can be cut open. */
const SOLID = ['body', 'item', 'person'] as const
const isSolidKind = (kind: Kind): kind is (typeof SOLID)[number] => (SOLID as readonly Kind[]).includes(kind)

>>>>>>> theirs
interface Placed {
  shape: Shape
  floor: Floor
  /** Every floor that has a part of it: a slab takes away the linings that it carries. */
  floors: Floor[]
  looks: number[]
}

export function createBuilding(shared: Shared, looks: Looks) {
  const world = new World()
  const casters = new World()
  casters.matrixAutoUpdate = false
  const floors = new Map<string, Floor>()
  const placed = new Map<Id, Placed>()
  const solids = new Map<Id, Solid>()
  const caps = { body: capMaterial(false), item: capMaterial(true), person: capMaterial(true) }
  const plane = new PlaneGeometry(1, 1)
  /** The accent over what is chosen, in the storey where it stands. */
  const marked = new Map<Id, Group>()
  let chosen: readonly Id[] = []
  let finishes = new Map<Id, Finish>()
  let storeys: Scene['storeys'] = []
<<<<<<< ours
  let shown: Pick<Display, 'storey' | 'apart' | 'cut' | 'furniture'> = { storey: null, apart: 0, cut: null, furniture: true }
  /** The land at the foot of the building, or null while nothing is known of the ground. */
  let foot: Land['foot'] | null = null
  /** How much everything is raised so that the storeys in the earth come out of it. */
  let raised = 0
=======
  let shown: Shown = { storey: null, apart: 0, cut: null, furniture: true, people: false }
>>>>>>> theirs
  let moving: { from: Map<Floor, number>; since: number } | null = null

  // ---------------------------------------------------------------- storeys

  function floorOf(storey: Id, roofs: boolean): Floor {
    const key = `${storey}${roofs ? '/roofs' : ''}`
    const known = floors.get(key)
    if (known) return known
    const floor: Floor = { storey, roofs, shown: new Group(), casting: new Group(), materials: storeyMaterials(shared), parts: {}, goal: 0, order: 100 + floors.size * 10 }
    floors.set(key, floor)
    world.add(floor.shown)
    casters.add(floor.casting)
    arrange()
    for (const each of [floor.shown, floor.casting]) each.position.z = floor.goal
    return floor
  }

  function partOf(floor: Floor, kind: Kind): Part {
    const known = floor.parts[kind]
    if (known) return known
    const { materials } = floor
    const batch = createBatch(kind === 'body' || kind === 'lining', () => attach(part))
    const add = (group: Group, material: Material, order: number) => {
      const mesh = new Mesh(batch.faces, material)
      mesh.renderOrder = order
      mesh.frustumCulled = false
      group.add(mesh)
      return mesh
    }
    const part: Part = { batch, meshes: { faces: add(floor.shown, isSolidKind(kind) ? materials.solid : materials[kind], kind === 'glass' ? 20 : 0) } }
    if (isSolidKind(kind)) {
      const order = floor.order + 3 * SOLID.indexOf(kind)
      part.meshes.caster = add(floor.casting, materials.caster, 0)
      part.meshes.backs = add(floor.shown, materials.backs, order)
      part.meshes.fronts = add(floor.shown, materials.fronts, order + 1)
      const cap = (part.meshes.cap = add(floor.shown, caps[kind], order + 2))
      cap.geometry = plane
    }
    if (batch.lines) part.meshes.lines = add(floor.shown, kind === 'lining' ? materials.liningLines : materials.lines, 10)
    floor.parts[kind] = part
    return part
  }

  function attach({ batch, meshes }: Part) {
    for (const mesh of [meshes.faces, meshes.caster, meshes.backs, meshes.fronts]) if (mesh) mesh.geometry = batch.faces
    if (meshes.lines && batch.lines) meshes.lines.geometry = batch.lines
  }

  /** A lift goes through every storey. Cut or opened, the building shows its empty shaft instead. */
  const hides = (shape: Shape) => shape.type === 'lift' && (shown.storey !== null || shown.cut !== null)

  /** Furniture and people each have their own switch. */
  const isPutAway = ({ type, isPerson }: Shape) => type === 'item' && !(isPerson ? shown.people : shown.furniture)

  /** Applies what is displayed to every storey. The storeys then move to their place by `step`. */
  function arrange() {
    // The halves of a split level have the same order, and stay together.
    const orders = [...new Set(storeys.map(({ order }) => order))].sort((a, b) => a - b)
    const rank = new Map(storeys.map(({ id, order }) => [id, orders.indexOf(order)]))
    const buried = depth()
    raised = buried > 0 ? buried * Math.min(1, shown.apart / CLEAR_OF_EARTH) + shown.apart : 0
    const isolated = shown.storey === null ? undefined : rank.get(shown.storey)
    const middle = centre()
    for (const floor of floors.values()) {
      const level = rank.get(floor.storey) ?? 0
      const { materials, parts } = floor
      // The storeys below stay, paler, because they show where the isolated one stands. Its own roofs would hide it.
      const visible = isolated === undefined || level < isolated || (level === isolated && !floor.roofs)
      materials.uMuted.value = isolated !== undefined && level < isolated ? MUTED : 0
      floor.shown.visible = floor.casting.visible = visible
      floor.goal = raised + shown.apart * (level + (floor.roofs && level === orders.length - 1 ? 1 : 0))
      const cut = shown.cut
      const plane = cut && planeOf(cut, middle)
      if (plane && cut.kind === 'vertical') materials.uCut.value.set(...plane)
      for (const kind of KINDS) {
        const part = parts[kind]
        if (!part) continue
        const on = !part.batch.empty && (kind !== 'item' || shown.furniture) && (kind !== 'person' || shown.people)
        const { faces, caster, lines, backs, fronts, cap } = part.meshes
        faces.visible = on
        if (caster) caster.visible = on
        if (lines) lines.visible = on
        for (const mesh of [backs, fronts, cap]) if (mesh) mesh.visible = on && cut !== null
        if (cap && plane) layCap(cap, plane, middle, reach() * 4)
      }
      const { solid, glass, lining, lines, liningLines, caster, backs, fronts, chosen, chosenLines } = materials
      setCut([solid, glass, lining, lines, liningLines, caster, backs, fronts, chosen, chosenLines], cut !== null)
      // Beside a cut it would stand out in front of the cut face.
      lining.polygonOffset = cut !== null
    }
    for (const [id, { shape, floor }] of placed) if (shape.type === 'lift') floor.parts.body?.batch.hide(id, hides(shape))
    for (const [id, group] of marked) showMark(id, group)
    follow()
  }

  /** What depends on the height at which a storey is drawn while it moves. */
  function follow() {
    for (const floor of floors.values()) {
      if (shown.cut?.kind === 'horizontal') floor.materials.uCut.value.set(0, 0, 1, planeOf(shown.cut, centre())[3] + floor.shown.position.z)
    }
  }

  // ---------------------------------------------------------------- shapes

  function remove(id: Id) {
    const old = placed.get(id)
    if (!old) return
    for (const floor of old.floors) for (const kind of KINDS) floor.parts[kind]?.batch.remove(id)
    for (const look of old.looks) looks.release(look)
    placed.delete(id)
    solids.delete(id)
  }

  function put(shape: Shape) {
    const { id } = shape
    const own = floorOf(shape.storey, shape.type === 'roof')
    const old = placed.get(id)
    const level = storeys.find((storey) => storey.id === shape.storey)?.elevation ?? 0
    const pieces = new Map([[own, []], ...groupBy(shape.pieces, ({ carrier }) => (carrier ? floorOf(carrier.storey, carrier.isRoof) : own))])
    const taken: number[] = []
    for (const [floor, carried] of pieces) {
      const { outline, ...rest } = shape
      const { sorted, used } = paintShape({ ...rest, pieces: carried, ...(outline && floor === own && { outline }) }, level, finishes, looks)
      taken.push(...used)
      for (const kind of KINDS) {
        if (sorted[kind].length > 0) partOf(floor, kind).batch.put(id, sorted[kind])
        else floor.parts[kind]?.batch.remove(id)
      }
    }
    for (const floor of old?.floors ?? []) if (!pieces.has(floor)) for (const kind of KINDS) floor.parts[kind]?.batch.remove(id)
    // The old looks are given back last, so that a look used again keeps its texture.
    if (old) for (const look of old.looks) looks.release(look)
    placed.set(id, { shape, floor: own, floors: [...pieces.keys()], looks: taken })
    solids.set(id, createSolid(shape))
  }

  // ---------------------------------------------------------------- selection

  function unmark(id: Id) {
    const group = marked.get(id)
    if (!group) return
    group.removeFromParent()
    for (const child of group.children) (child as Mesh).geometry.dispose()
    marked.delete(id)
  }

  const showMark = (id: Id, group: Group) => {
    const shape = placed.get(id)?.shape
    group.visible = !shape || !isPutAway(shape)
  }

  function mark(id: Id) {
    const found = placed.get(id)
    if (!found || marked.has(id)) return
    const { shown: on, materials } = found.floor
    const group = new Group()
    for (const { positions, indices } of solids.get(id)!.pieces) {
      const faces = new BufferGeometry()
      faces.setAttribute('position', new BufferAttribute(positions, 3))
      faces.setIndex(new BufferAttribute(indices, 1))
      group.add(new Mesh(faces, materials.chosen), new Mesh(linesGeometry(skinOf(positions, indices, found.shape.isPerson).edges), materials.chosenLines))
    }
    for (const child of group.children) {
      child.renderOrder = 30
      child.frustumCulled = false
    }
    on.add(group)
    marked.set(id, group)
    showMark(id, group)
  }

  // ---------------------------------------------------------------- measures

  let known: { centre: Spot3; reach: number } | null = null

  /** How far the storeys whose floor lies in the earth go down under the land. */
  function depth(): number {
    if (!foot) return 0
    const lowest = (storey: Id) => [...solids.values()].reduce((low, { box, shape }) => (shape.storey === storey ? Math.min(low, box.min.z) : low), Infinity)
    const buried = storeys.filter(({ elevation }) => elevation !== null && elevation < foot!.low + GROUND)
    return Math.max(0, foot.high - Math.min(...buried.map(({ id }) => lowest(id))))
  }

  const isOut = () => [...solids.values()].some(({ box }) => !box.isEmpty() && box.max.z > (foot?.low ?? GROUND))

  /** What lies lower is not seen, as long as nothing opens the earth. */
  function lowestSeen(): number {
    if (!foot) return GROUND
    const floor = storeys.find(({ id }) => id === shown.storey)?.elevation ?? null
    if (floor !== null) return Math.min(foot.low, floor + GROUND)
    return shown.cut || shown.apart > 0 ? -Infinity : foot.low
  }

  /** The box around everything above the ground, where it belongs in the project. All that is in the earth counts when nothing stands out of it. */
  function measured() {
    if (known) return known
    const floor = isOut() ? foot?.low ?? GROUND : -Infinity
    const low = new Vector3(Infinity, Infinity, Infinity)
    const high = new Vector3(-Infinity, -Infinity, -Infinity)
<<<<<<< ours
    for (const { box } of solids.values()) {
      if (box.isEmpty() || box.max.z <= floor) continue
=======
    for (const { box, shape } of solids.values()) {
      // Someone who comes or goes does not move the picture.
      if (shape.isPerson || box.isEmpty() || box.max.z <= GROUND) continue
>>>>>>> theirs
      low.min(box.min)
      high.max(box.max)
    }
    const middle: Spot3 = low.x < high.x ? [(low.x + high.x) / 2, (low.y + high.y) / 2, (Math.max(low.z, floor) + high.z) / 2] : [0, 0, 0]
    return (known = { centre: middle, reach: low.x < high.x ? low.distanceTo(high) / 2 : 5 })
  }
  const centre = () => measured().centre
  const reach = () => measured().reach

  /** Around everything that is visible, where it is going to be. Or around everything that gives or takes a shadow, where it is now. */
  function corners(now = false): Spot3[] {
    const found: Spot3[] = []
    const lowest = now && foot ? -Infinity : lowestSeen()
    // Of a building that is all in the earth, one looks at the place where it lies.
    const isBuried = foot !== null && !isOut()
    for (const solid of solids.values()) {
      const { box, shape } = solid
      const { floor } = placed.get(shape.id)!
<<<<<<< ours
      if (box.isEmpty() || (box.max.z <= lowest && !isBuried) || !floor.shown.visible || hides(shape)) continue
=======
      if (box.isEmpty() || box.max.z <= GROUND || !floor.shown.visible || hides(shape) || isPutAway(shape)) continue
>>>>>>> theirs
      const lift = now ? floor.shown.position.z : floor.goal
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) {
        for (const z of [Math.max(box.min.z, lowest), Math.max(box.max.z, lowest)]) found.push([x, y, z + lift])
      }
    }
    return found
  }

  return {
    world, casters, solids, centre, reach, corners, arrange,
    get raised() { return raised },

    setFoot(next: Land['foot'] | null) {
      foot = next
      known = null
      arrange()
    },

    setShapes(shapes: ReadonlyMap<Id, Shape | null>) {
      for (const [id, shape] of shapes) {
        if (shape) put(shape)
        else remove(id)
      }
      for (const id of chosen) {
        if (shapes.has(id)) unmark(id)
        mark(id)
      }
      known = null
      arrange()
    },

    setScene(scene: Scene) {
      const before = finishes
      finishes = new Map(scene.finishes.map((finish) => [finish.id, finish]))
      storeys = scene.storeys
      const changed = (id: Id | null) => id !== null && (before.get(id)?.colour !== finishes.get(id)?.colour || before.get(id)?.pattern !== finishes.get(id)?.pattern)
      for (const { shape } of [...placed.values()]) if (shape.outline || shape.pieces.some((piece) => changed(piece.finish))) put(shape)
      arrange()
    },

    /** Returns true when the storeys have to move. */
    show(display: Shown, now: number, instant: boolean) {
      shown = display
      arrange()
      const far = [...floors.values()].filter((floor) => floor.shown.position.z !== floor.goal)
      moving = far.length === 0 ? null : { from: new Map(far.map((floor) => [floor, floor.shown.position.z])), since: instant ? -Infinity : now }
      return moving !== null
    },

    /** Moves the storeys. Returns true while they move. */
    step(now: number): boolean {
      if (!moving) return false
      const t = Math.min(1, (now - moving.since) / STOREY_TIME)
      const eased = 1 - (1 - t) ** 3
      for (const [floor, from] of moving.from) {
        const height = t === 1 ? floor.goal : from + (floor.goal - from) * eased
        floor.shown.position.z = floor.casting.position.z = height
      }
      follow()
      if (t === 1) moving = null
      return true
    },

    choose(ids: readonly Id[]) {
      for (const id of chosen) if (!ids.includes(id)) unmark(id)
      chosen = ids
      for (const id of ids) mark(id)
    },

    /** How a line of sight meets each solid, with what is hidden, raised or cut away. */
    sight(origin: Vector3, direction: Vector3, furniture = true): (solid: Solid) => Sight | null {
      return ({ shape }) => {
        const { floor } = placed.get(shape.id)!
<<<<<<< ours
        if (!floor.shown.visible || (shape.type === 'item' && !(furniture && shown.furniture)) || hides(shape)) return null
        return sightPast(shown.cut && floor.materials.uCut.value, floor.shown.position.z, origin, direction)
=======
        if (!floor.shown.visible || (shape.type === 'item' && !furniture) || isPutAway(shape) || hides(shape)) return null
        const lift = floor.shown.position.z
        if (!shown.cut) return { lift, near: 0, far: Infinity }
        const { x, y, z, w } = floor.materials.uCut.value
        const room = w - (origin.x * x + origin.y * y + origin.z * z)
        const towards = direction.x * x + direction.y * y + direction.z * z
        if (room >= 0) return { lift, near: 0, far: towards > 0 ? room / towards : Infinity }
        return towards < 0 ? { lift, near: room / towards, far: Infinity } : null
>>>>>>> theirs
      }
    },

    /** How much a point of a storey is raised on the screen, or null when it is hidden. */
    liftOf(storey: Id, [x, y, z]: Spot3): number | null {
      const floor = floors.get(storey)
      if (!floor?.shown.visible) return null
      const lift = floor.shown.position.z
      const cut = floor.materials.uCut.value
      return shown.cut && x * cut.x + y * cut.y + (z + lift) * cut.z > cut.w ? null : lift
    },

    dispose() {
      for (const id of [...marked.keys()]) unmark(id)
      for (const { parts, materials } of floors.values()) {
        for (const part of Object.values(parts)) part.batch.dispose()
        for (const value of Object.values(materials)) if ('dispose' in value) value.dispose()
      }
      for (const material of Object.values(caps)) material.dispose()
      plane.dispose()
    },
  }
}
