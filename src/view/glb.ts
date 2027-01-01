import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, RepeatWrapping, Scene as World, SRGBColorSpace, type Texture } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { ElementType, Finish, Id } from '../core/types'
import type { Land } from '../ground/land'
import type { Piece, Shape } from '../shapes/types'
import { GLASS_TINT, GROUND_COLOUR, NEUTRAL } from './constants'
import { skinOf } from './crease'
import type { Scene, TextureSource } from './types'

const PIXELS = 512
const PLAIN = new Set<Finish['pattern']>(['plain', 'metal', 'glass'])

const NAMES: Record<ElementType, string> = {
  wall: 'Mur', opening: 'Ouverture', slab: 'Dalle', roof: 'Toiture', stair: 'Escalier', pillar: 'Poteau', railing: 'Garde-corps',
  lift: 'Ascenseur', footing: 'Fondation', room: 'Pièce', limit: 'Limite', item: 'Mobilier',
}

/**
 * The building for other software: in metres, y up, a group for each storey, a name for each element and each finish. With it goes the
 * land, when the architect drew where it ends.
 */
export async function makeGlb(shapes: Iterable<Shape>, scene: Scene, texture: TextureSource, land: Land | null): Promise<Blob> {
  const finishes = new Map(scene.finishes.map((finish) => [finish.id, finish]))
  const materials = new Map<string, MeshStandardMaterial>()
  const textures: Texture[] = []
  const world = new World()
  world.name = 'Bâtiment'
  const storeys = new Map<Id, Group>()
  for (const { id, name } of [...scene.storeys].sort((a, b) => a.order - b.order)) {
    const group = new Group()
    group.name = name
    storeys.set(id, group)
    world.add(group)
  }

  function tiled(data: Uint8ClampedArray, scale: number, colour: boolean): Texture {
    // The exporter only turns the relief to the direction of the file when it can draw the texture.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = PIXELS
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), PIXELS, PIXELS), 0, 0)
    const map = new CanvasTexture(canvas)
    map.flipY = false
    map.wrapS = map.wrapT = RepeatWrapping
    map.repeat.set(scale, scale)
    if (colour) map.colorSpace = SRGBColorSpace
    textures.push(map)
    return map
  }

  async function materialOf(piece: Piece): Promise<MeshStandardMaterial> {
    const finish = piece.finish === null ? undefined : finishes.get(piece.finish)
    const colour = piece.colour ?? finish?.colour ?? (piece.role === 'glass' ? GLASS_TINT : NEUTRAL)
    const clear = piece.role === 'glass' || finish?.pattern === 'glass'
    const key = `${finish?.id} ${colour} ${clear}`
    let material = materials.get(key)
    if (material) return material
    material = new MeshStandardMaterial({ color: colour, roughness: clear ? 0.05 : 0.85, metalness: finish?.pattern === 'metal' ? 0.6 : 0 })
    material.name = finish?.name ?? (clear ? 'Verre' : `Couleur ${colour}`)
    if (clear) Object.assign(material, { transparent: true, opacity: 0.3 })
    if (finish && !PLAIN.has(finish.pattern)) {
      const made = await texture({ pattern: finish.pattern, colour }, PIXELS)
      material.color.set('#ffffff')
      material.map = tiled(made.colour, 1 / made.size, true)
      if (made.normal) material.normalMap = tiled(made.normal, 1 / made.size, false)
      material.roughness = made.roughness
      material.metalness = made.metalness
    }
    materials.set(key, material)
    return material
  }

  const missing: string[] = []
  for (const shape of shapes) {
    if (shape.incomplete.length > 0) missing.push(...shape.incomplete)
    if (shape.pieces.length === 0) continue
    const element = new Group()
    element.name = `${NAMES[shape.type]} ${shape.id}`
    // One mesh for each finish: most software cannot show several on one.
    const looks = new Map<MeshStandardMaterial, Piece[]>()
    for (const piece of shape.pieces) {
      const material = await materialOf(piece)
      looks.set(material, [...(looks.get(material) ?? []), piece])
    }
    for (const [material, pieces] of looks) {
      const mesh = new Mesh(geometryOf(pieces), material)
      mesh.name = `${element.name} – ${material.name}`
      element.add(mesh)
    }
    ;(storeys.get(shape.storey) ?? world).add(element)
  }
  if (land?.beyond) {
    const group = new Group()
    group.name = 'Terrain'
    for (const [name, volume, colour] of [['Terre', land.earth, GROUND_COLOUR], ...land.walls.map((wall) => ['Mur de soutènement', wall, NEUTRAL] as const)] as const) {
      if (!volume) continue
      const piece: Piece = { role: 'body', finish: null, colour, ...volume }
      const mesh = new Mesh(geometryOf([piece]), await materialOf(piece))
      mesh.name = name
      group.add(mesh)
    }
    world.add(group)
  }
  if (missing.length > 0) world.userData.incomplet = [...new Set(missing)]

  try {
    const file = await new GLTFExporter().parseAsync(world, { binary: true })
    return new Blob([file as ArrayBuffer], { type: 'model/gltf-binary' })
  } finally {
    world.traverse((object) => object instanceof Mesh && object.geometry.dispose())
    for (const material of materials.values()) material.dispose()
    for (const each of textures) each.dispose()
  }
}

/** From project axes, with z up, to those of the file, with y up. Finishes are laid in metres, as on the screen. */
function geometryOf(pieces: readonly Piece[]): BufferGeometry {
  const skins = pieces.map((piece) => skinOf(piece.positions, piece.indices))
  const count = skins.reduce((sum, skin) => sum + skin.positions.length / 3, 0)
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const places = new Float32Array(count * 2)
  const indices = new Uint32Array(skins.reduce((sum, skin) => sum + skin.triangles.length, 0))
  let [v, c] = [0, 0]
  for (const skin of skins) {
    const size = skin.positions.length / 3
    for (let i = 0; i < size; i++) {
      const [x, y, z] = [skin.positions[i * 3]!, skin.positions[i * 3 + 1]!, skin.positions[i * 3 + 2]!]
      const [a, b, d] = [skin.normals[i * 4]!, skin.normals[i * 4 + 1]!, skin.normals[i * 4 + 2]!]
      const long = Math.hypot(a, b, d) || 1
      const [nx, ny, nz] = [a / long, b / long, d / long]
      positions.set([x, z, -y], (v + i) * 3)
      normals.set([nx, nz, -ny], (v + i) * 3)
      const flat = Math.hypot(nx, ny)
      const [tx, ty] = Math.abs(nz) > 0.999 ? [1, 0] : [-ny / flat, nx / flat]
      places.set([x * tx + y * ty, x * -nz * ty + y * nz * tx + z * (nx * ty - ny * tx)], (v + i) * 2)
    }
    for (let i = 0; i < skin.triangles.length; i++) indices[c + i] = skin.triangles[i]! + v
    v += size
    c += skin.triangles.length
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(places, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}
