import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Material, type Scene as World, type Vector3 } from 'three'
import { heightOfLand } from '../ground/at'
import { FAR } from '../ground/constants'
import type { Land } from '../ground/types'
import { contains } from '../plan/polygon'
import type { Volume } from '../shapes/types'
import { linesGeometry } from './batch'
import { BEYOND_COLOUR, GROUND, NEUTRAL } from './constants'
import { MEASURED } from './corners'
import { skinOf, type Skin } from './crease'
import { planeOf, type CutPlane, type Spot3 } from './frame'
import { capMaterial, groundMaterial, layCap, setCut, soilMaterial, storeyMaterials, type GroundEnd, type Shared } from './materials'
import { createSolid, sightPast, type Sight, type Solid } from './solids'
import type { Display, Scene } from './types'

/** Land that rises less than this over the floor of an isolated storey does not hide it. */
const BURIED = 0.5
/** Faces as steep as this, given by the height of their normal, throw the shadows in what is dug. The land itself is too flat to. */
const STEEP = 0.9
/** What is drawn when: the cut faces before those of the building, which are counted from 100, and the ground after all that hides it. */
const ORDER = { soil: 90, walls: 93, ground: 900 }

/**
 * How the land is cut for what is displayed: by the plane that cuts the building, or level with the floor of an isolated storey that lies
 * in the earth, as if everything above it had been dug away.
 */
export function cutOfLand({ storey, cut }: Pick<Display, 'storey' | 'cut'>, storeys: Scene['storeys'], foot: Land['foot'], middle: Spot3): { plane: CutPlane | null; isDugAway: boolean } {
  const floor = storeys.find(({ id }) => id === storey)?.elevation ?? null
  if (floor === null) return { plane: cut && planeOf(cut, middle), isDugAway: false }
  if (foot.high < floor + BURIED) return { plane: null, isDugAway: false }
  return { plane: [0, 0, 1, Math.min(floor + GROUND, cut?.kind === 'horizontal' ? cut.height : Infinity)], isDugAway: true }
}

/** The ground around the building as volumes: what one sees of it, what darkens what is dug in it, and what one stands on. */
export function createGround(shared: Shared, world: World, casters: World, uGroundEnd: GroundEnd) {
  const [shown, casting] = [new Group(), new Group()]
  world.add(shown)
  casters.add(casting)
  const { uCut, solid, lines, caster, backs, fronts } = storeyMaterials(shared)
  const earth = groundMaterial(shared, uGroundEnd, { uCut })
  const paler = groundMaterial(shared, uGroundEnd, { uCut, colour: BEYOND_COLOUR })
  const sheet = new PlaneGeometry(1, 1)
  const cap = (material: Material) => new Mesh(sheet, material)
  const caps = { soil: cap(soilMaterial(shared, uGroundEnd)), dugAway: cap(groundMaterial(shared, uGroundEnd, { isCap: true })), walls: cap(capMaterial(false)) }
  /** Level ground in place of the land that is dug away, or what remains of its sides would darken it. */
  const measured = new Mesh(sheet, new MeshBasicMaterial())
  measured.layers.set(MEASURED)
  let land: Land | null = null
  let solids: Solid[] = []
  let isCut = false

  function add(group: Group, geometry: BufferGeometry, material: Material, order = 0) {
    const mesh = new Mesh(geometry, material)
    mesh.renderOrder = order
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }

  /** One volume, with what counts its cut faces. */
  function lay(volume: Volume, material: Material, order: number, cutFaces: number) {
    const skin = skinOf(volume.positions, volume.indices)
    const faces = geometryOf(skin)
    add(shown, faces, material, order)
    for (const [material, after] of [[backs, 0], [fronts, 1]] as const) add(shown, faces, material, cutFaces + after).userData.isCounting = true
    return { skin, faces }
  }

  function clear() {
    for (const group of [shown, casting]) {
      for (const child of group.children as Mesh[]) if (child.geometry !== sheet) child.geometry.dispose()
      group.clear()
    }
    solids = []
  }

  function build({ earth: own, beyond, walls }: Land, isAlone: boolean) {
    const isEndless = beyond === null
    const outside = isAlone ? beyond : null
    for (const [volume, material] of [[own, earth], [outside, paler]] as const) {
      if (!volume) continue
      const { skin, faces } = lay(volume, material, ORDER.ground, ORDER.soil)
      add(casting, faces, caster).layers.set(MEASURED)
      add(casting, geometryOf({ ...skin, triangles: steepOf(skin) }), caster)
      if (material === earth) add(shown, linesGeometry(isEndless ? withoutRim(skin) : skin.edges), lines, 10)
    }
    for (const volume of walls) {
      const { skin, faces } = lay(volume, solid, 0, ORDER.walls)
      add(casting, faces, caster)
      add(shown, linesGeometry(skin.edges), lines, 10)
    }
    for (const [mesh, order] of [[caps.soil, ORDER.soil], [caps.dugAway, ORDER.soil], [caps.walls, ORDER.walls]] as const) {
      mesh.renderOrder = order + 2
      shown.add(mesh)
    }
    casting.add(measured)
    solids = [own, outside, ...walls].flatMap((volume, i) => (volume ? [createSolid({
      id: `ground:${i}`, type: 'footing', storey: '', incomplete: [], pieces: [{ role: 'body', finish: null, ...volume }],
    })] : []))
  }

  return {
    get solids(): readonly Solid[] { return solids },
    get land() { return land },

    /** Something else is the ground outside what the architect drew when the land is not alone. */
    setLand(next: Land | null, isAlone = true) {
      clear()
      land = next
      if (land) build(land, isAlone)
    },

    /** Applies what is displayed. `middle` is the centre of the building. */
    arrange(display: Pick<Display, 'storey' | 'cut'>, storeys: Scene['storeys'], middle: Spot3) {
      if (!land) return
      const { plane, isDugAway } = cutOfLand(display, storeys, land.foot, middle)
      isCut = plane !== null
      if (plane) uCut.value.set(...plane)
      setCut([earth, paler, solid, lines, caster, backs, fronts], isCut)
      for (const child of shown.children) if (child.userData.isCounting) child.visible = isCut
      for (const [name, mesh] of Object.entries(caps)) {
        mesh.visible = isCut && (name === 'walls' || (name === 'dugAway') === isDugAway)
        if (plane) layCap(mesh, plane, middle, 4 * FAR)
      }
      measured.visible = isDugAway
      if (plane) layCap(measured, plane, middle, 4 * FAR)
    },

    sight: (origin: Vector3, direction: Vector3): Sight | null => sightPast(isCut ? uCut.value : null, 0, origin, direction),

    /** Whether the volumes of the land are the ground at a place. */
    isOn: (x: number, y: number) => land !== null && contains(land.outline, [x, y]),

    /** The height of the land, as it was before anything was dug. Level 0,00 while nothing is known of it. */
    heightAt: (x: number, y: number) => (land ? heightOfLand(land, [x, y]) : 0),

    /** Around what was dug beside the building, which throws shadows and takes them. */
    corners(): Spot3[] {
      if (!land?.dug) return []
      const { from, to } = land.dug
      return [from[0], to[0]].flatMap((x) => [from[1], to[1]].flatMap((y) => [from[2], to[2]].map((z): Spot3 => [x, y, z])))
    },

    dispose() {
      clear()
      sheet.dispose()
      for (const material of [earth, paler, solid, lines, caster, backs, fronts, measured.material, ...Object.values(caps).map(({ material }) => material)]) material.dispose()
    },
  }
}

/** The neutral look of what has no finish: its colour, then the number of an even surface. */
const NEUTRAL_PAINT = [...new Color(NEUTRAL).convertLinearToSRGB().toArray().map((part) => Math.round(part * 255)), 0]

function geometryOf({ positions, normals, triangles }: Skin): BufferGeometry {
  const geometry = new BufferGeometry()
  const paint = new Uint8Array((positions.length / 3) * 4)
  for (let i = 0; i < paint.length; i++) paint[i] = NEUTRAL_PAINT[i % 4]!
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 4, true))
  geometry.setAttribute('paint', new BufferAttribute(paint, 4, true))
  geometry.setIndex(new BufferAttribute(triangles, 1))
  return geometry
}

const steepOf = ({ normals, triangles }: Skin) => {
  const heightOf = (corner: number) => normals[corner * 4 + 2]! / 32767
  return triangles.filter((_, i) => heightOf(triangles[i - (i % 3)]!) < STEEP)
}

/** Without the edges where the ground ends, which is only where it is no longer shown. */
function withoutRim({ edges, positions }: Skin): Float32Array {
  const [low, high] = [[Infinity, Infinity], [-Infinity, -Infinity]]
  positions.forEach((value, i) => {
    if (i % 3 === 2) return
    low[i % 3] = Math.min(low[i % 3]!, value)
    high[i % 3] = Math.max(high[i % 3]!, value)
  })
  const isOnRim = (at: number) => [0, 1].some((axis) => edges[at + axis] === low[axis] || edges[at + axis] === high[axis])
  return edges.filter((_, i) => !isOnRim(i - (i % 6)) && !isOnRim(i - (i % 6) + 3))
}
