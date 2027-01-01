import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, DoubleSide, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial, Vector3, Vector4, ZeroFactor,
  type IUniform, type Scene, type ShaderMaterialParameters, type WebGLRenderer,
} from 'three'
import { linesGeometry } from '../../view/batch'
import { GROUND, INK } from '../../view/constants'
import { MEASURED } from '../../view/corners'
import type { Spot3 } from '../../view/frame'
import { createLight, type Light } from '../../view/light'
import type { Shared } from '../../view/materials'
import { chunks } from '../../view/shaders'
import { MARGIN } from '../constants'
import { hiding, type Hero } from '../model/hiding'
import { landOf, type Land } from '../model/land'
import { OWNER, type AroundModel, type Mesh as Shape } from '../types'
import { FOREGROUND, LINES, MELTS, TONES } from './looks'
import * as shaders from './shaders'

/** The neighbourhood in the viewer. It takes four draws in a picture, whatever its size. */
export interface Stand extends Land {
  /** For the scene that is shown, and for the one that throws shadows and has corners. */
  shown: Group
  casting: Group
  /** Null takes everything away. */
  setModel(model: AroundModel | null): void
  /** False as long as there is no model. The flat ground of the viewer is hidden while it is true. */
  isShown(): boolean
  show(on: boolean): void
  /**
   * Lowers what stands between the eye and the building. Null, during a visit, puts everything back.
   * True while something still moves. `now` is in milliseconds, Infinity for a picture that waits for nothing.
   */
  clearView(now: number, view: { eye: Spot3; hero: Hero } | null): boolean
  /** The ground around the building where the shadows of the neighbours are seen from nearby: they get the fine map. */
  foreground(hero: Hero): Spot3[]
  /** How far the last thing is from a place. */
  farFrom(eye: Spot3): number
  setSun: Light['setSun']
  stale: Light['stale']
  sample: Light['sample']
  /** Like the light of the building, with the same casters. Nothing is drawn while the neighbourhood is hidden. */
  update(casters: Scene, pace: 'moving' | 'still' | 'whole'): boolean
  dispose(): void
}

const over: ShaderMaterialParameters = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: DoubleSide }

/** Place of the number that says how far a thing is lowered. */
const DOWN = 6
/** The time that it takes, and the most that one picture adds to it. In milliseconds. */
const LOWERING = 260
const LONGEST = 50

/** The edge of a ball covers a part of its pixels. Drawn after the sky, so that the picture stays opaque there. */
const smoothEdge: ShaderMaterialParameters = {
  side: DoubleSide, alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor,
}

export function createStand(renderer: WebGLRenderer, shared: Shared): Stand {
  const [shown, casting] = [new Group(), new Group()]
  shown.visible = casting.visible = false
  let light: Light | null = null
  let sun: Spot3 | null = null
  let land: Land | null = null
  let isOn = true
  let corners: Spot3[] = []
  let textures: DataTexture[] = []
  let things: DataTexture | null = null
  let hides: ReturnType<typeof hiding> | null = null
  let before = 0

  const uStanding: IUniform = { value: null }
  const uMelts = { value: new Vector4() }
  const uToPicture = { value: new Matrix3() }
  const uPicture: IUniform = { value: null }
  const uRange = { value: 1 }
  const tone = (name: keyof typeof TONES): IUniform<Color> => ({ value: new Color(TONES[name]) })
  const owned = { uStanding }
  const wide: Record<string, IUniform> = { uMelts }

  const make = (vertex: string, fragment: string, uniforms: Record<string, IUniform>, own: ShaderMaterialParameters = {}) =>
    new ShaderMaterial({ vertexShader: shaders.standing + vertex, fragmentShader: fragment, uniforms, ...own })
  const lit = (parts: { vertex: string; fragment: string }, uniforms: Record<string, IUniform>, own: ShaderMaterialParameters = {}, before = '') =>
    make(parts.vertex, before + chunks.film + chunks.sky + chunks.light + shaders.wideLight + parts.fragment, { ...shared, ...owned, ...wide, ...uniforms }, own)

  /** The second light takes as much memory as the first one, so it is made for the first neighbourhood only. */
  function prepare() {
    if (light) return
    light = createLight(renderer)
    light.setSun(sun)
    const { uSunMatrix, uSunTexel, uSunMap, uSkyBall, uSkyMap } = light.uniforms
    Object.assign(wide, { uWideSunMatrix: uSunMatrix, uWideSunTexel: uSunTexel, uWideSunMap: uSunMap, uWideSkyBall: uSkyBall, uWideSkyMap: uSkyMap })
  }

  function clear() {
    for (const group of [shown, casting]) {
      for (const mesh of group.children as Array<Mesh<BufferGeometry, ShaderMaterial>>) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      group.clear()
    }
    for (const texture of textures) texture.dispose()
    textures = []
  }

  function add(group: Group, geometry: BufferGeometry, material: ShaderMaterial, order = 0): Mesh {
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    group.add(mesh)
    return mesh
  }

  const texture = (made: DataTexture) => {
    made.needsUpdate = true
    textures.push(made)
    return made
  }

  function build({ standing, volumes, edges, crowns, relief, ground, centre, radius, low, high }: AroundModel) {
    prepare()
    const rows = Math.max(1, Math.ceil(standing.length / OWNER / shaders.ROW))
    const table = new Float32Array(rows * shaders.ROW * OWNER)
    table.set(standing)
    things = uStanding.value = texture(new DataTexture(table, shaders.ROW * 2, rows, RGBAFormat, FloatType))
    hides = hiding({ standing, edges, crowns })

    const picture = texture(new DataTexture(ground.distances, ground.size, ground.size, RGBAFormat))
    picture.minFilter = LinearMipmapLinearFilter
    picture.magFilter = LinearFilter
    picture.generateMipmaps = true
    picture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    uPicture.value = picture
    const [a, b, c, d, e, f] = ground.place
    uToPicture.value.set(a, b, c, d, e, f, 0, 0, 1)
    uRange.value = (4 * 2 * (radius + MARGIN)) / ground.size
    uMelts.value.set(...centre, radius * MELTS.from, radius * MELTS.to)
    const box = [-radius, radius]
    corners = box.flatMap((x) => box.flatMap((y) => [low, high].map((z): Spot3 => [centre[0] + x, centre[1] + y, z])))

    const body = geometryOf(volumes)
    body.setAttribute('owner', new BufferAttribute(volumes.owners, 1))
    const land = geometryOf(relief)
    const lines = linesGeometry(edges.ends)
    lines.setAttribute('owner', new InstancedBufferAttribute(edges.owners, 1))
    const balls = new InstancedBufferGeometry()
    balls.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    balls.setIndex([0, 1, 2, 0, 2, 3])
    balls.setAttribute('ball', new InstancedBufferAttribute(crowns.balls, 4))
    balls.setAttribute('owner', new InstancedBufferAttribute(crowns.owners, 1))
    balls.instanceCount = crowns.owners.length

    const ink = new Color(INK).convertLinearToSRGB()
    add(shown, body, lit(shaders.volume, { uMeasured: tone('measured'), uEstimated: tone('estimated') }))
    add(shown, balls, lit(shaders.crown, { uCrown: tone('crown') }, smoothEdge, shaders.crown.ball), 1050)
    add(shown, land, lit(shaders.relief, { uToPicture, uPicture, uRange, uPlot: tone('plot'), uStreet: tone('street'), uPavement: tone('pavement'), uGreen: tone('green'), uWater: tone('water') }, { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), 2)
    add(shown, lines, make(shaders.edge.vertex, shaders.edge.fragment, {
      ...owned, uMelts, uPixel: shared.uPixel, uWidth: { value: LINES.width }, uNearer: { value: LINES.nearer },
      uLine: { value: new Vector4(ink.r, ink.g, ink.b, LINES.strength) },
    }, over), 1100)

    add(casting, body, make(shaders.caster.vertex, shaders.caster.fragment, owned, { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }))
    add(casting, balls, make(shaders.crown.vertex, shaders.crown.ball + shaders.crownCaster.fragment, owned, { side: DoubleSide }))
    add(casting, land, make(shaders.relief.vertex, shaders.caster.fragment, { ...owned, uToPicture }, { side: DoubleSide })).layers.set(MEASURED)
  }

  const isShown = () => isOn && land !== null

  return {
    shown, casting, isShown,
    setModel(next) {
      clear()
      land = next && landOf(next)
      if (next) build(next)
      shown.visible = casting.visible = isShown()
      light?.stale()
    },
    show(on) {
      isOn = on
      shown.visible = casting.visible = isShown()
      light?.stale()
    },
    clearView(now, view) {
      if (!isShown()) return false
      const low = view ? hides!(view.eye, view.hero) : null
      // After a pause, the movement starts from its beginning.
      const step = now === Infinity ? 1 : Math.min(LONGEST, Math.max(0, now - before)) / LOWERING
      if (now !== Infinity) before = now
      let [isMoving, hasMoved] = [false, false]
      const data = things!.image.data as Float32Array
      for (let at = DOWN, owner = 0; at < data.length; at += OWNER, owner++) {
        const goal = low?.has(owner) ? 1 : 0
        const gap = goal - data[at]!
        if (gap === 0) continue
        data[at] = Math.abs(gap) <= step ? goal : data[at]! + Math.sign(gap) * step
        hasMoved = true
        isMoving ||= data[at] !== goal
      }
      if (hasMoved) things!.needsUpdate = true
      return isMoving
    },
    foreground({ centre: [x, y], reach }) {
      const far = reach * FOREGROUND
      return isShown() ? [[-far, -far], [far, -far], [far, far], [-far, far]].map(([dx, dy]): Spot3 => [x + dx!, y + dy!, land!.ground(x + dx!, y + dy!)]) : []
    },
    farFrom([x, y, z]) {
      return Math.max(0, ...corners.map((corner) => new Vector3(...corner).distanceTo(new Vector3(x, y, z))))
    },
    ground: (x, y) => (isShown() ? land!.ground(x, y) : GROUND),
    isBuilt: (x, y) => isShown() && land!.isBuilt(x, y),
    obstacles: (x, y) => (isShown() ? land!.obstacles(x, y) : []),
    setSun(to) {
      sun = to
      light?.setSun(to)
    },
    stale: () => light?.stale(),
    sample: (number) => light?.sample(number),
    update: (casters, pace) => (isShown() ? light!.update(casters, corners, pace) : false),
    dispose() {
      clear()
      light?.dispose()
    },
  }
}

function geometryOf({ positions, normals, triangles }: Shape): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 4, true))
  geometry.setIndex(new BufferAttribute(triangles, 1))
  return geometry
}
