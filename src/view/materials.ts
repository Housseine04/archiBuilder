import {
  AlwaysStencilFunc, BackSide, Color, CustomBlending, DecrementWrapStencilOp, DoubleSide, FrontSide, IncrementWrapStencilOp, NotEqualStencilFunc,
  OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, Vector4, ZeroStencilOp, type IUniform, type Mesh, type ShaderMaterialParameters, type Vector2,
} from 'three'
import { ACCENT, CUT_ITEM_TONE, CUT_TONE, GROUND_COLOUR, INCOMPLETE, INK, LINE, MUTED_COLOUR, SELECTED_TINT, SOIL_COLOUR, SOIL_CUT_TONE } from './constants'
import type { Corners } from './corners'
import type { CutPlane, Spot3 } from './frame'
import type { Light } from './light'
import type { Looks } from './looks'
import * as shaders from './shaders'

/** Values read by every material. */
export type Shared = Light['uniforms'] & Looks['uniforms'] & Corners['uniforms'] & {
  uExposure: IUniform<number>
  uPixel: IUniform<Vector2>
}

const over: ShaderMaterialParameters = {
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
}

const make = ({ vertex, fragment }: { vertex: string; fragment: string }, uniforms: Record<string, IUniform>, own: ShaderMaterialParameters = {}) =>
  new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, ...own })

/** The materials of one storey. They differ from those of the others by the plane that cuts them and by how pale they are. */
export function storeyMaterials(shared: Shared) {
  const uCut = { value: new Vector4() }
  const uMuted = { value: 0 }
  const own = { ...shared, uCut, uMuted, uMutedColour: { value: new Color(MUTED_COLOUR) }, uIncomplete: { value: new Color(INCOMPLETE) } }
  const lines = (nearer: number) => make(shaders.line, { uCut, uWidth, uLine, uPixel: shared.uPixel, uNearer: { value: nearer } }, { ...over, side: DoubleSide })
  const uWidth = { value: LINE.width }
  const uLine = { value: new Vector4(...new Color(INK).convertLinearToSRGB().toArray(), LINE.strength) }
  const counting = (side: typeof FrontSide | typeof BackSide) => make(shaders.shape, { uCut, uTone: { value: new Vector4() } }, {
    side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: AlwaysStencilFunc,
    ...(side === BackSide
      ? { stencilFail: IncrementWrapStencilOp, stencilZFail: IncrementWrapStencilOp, stencilZPass: IncrementWrapStencilOp }
      : { stencilFail: DecrementWrapStencilOp, stencilZFail: DecrementWrapStencilOp, stencilZPass: DecrementWrapStencilOp }),
  })
  return {
    uCut, uMuted, uLine,
    solid: make(shaders.solid, own, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    glass: make(shaders.glass, own, { ...over, side: DoubleSide }),
    lines: lines(LINE.nearer),
    // Nothing moves a lining back but a cut, so that it hides the lines of what it covers. Its own lines stand out more instead.
    lining: make(shaders.solid, own, { polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    liningLines: lines(LINE.nearerOnLining),
    caster: make(shaders.shape, { uCut, uTone: { value: new Vector4(1, 0, 0, 1) } }, { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }),
    backs: counting(BackSide),
    fronts: counting(FrontSide),
  }
}

export type StoreyMaterials = ReturnType<typeof storeyMaterials>

const cap: ShaderMaterialParameters = {
  side: DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc, stencilFail: ZeroStencilOp, stencilZFail: ZeroStencilOp, stencilZPass: ZeroStencilOp,
}

/** Fills the inside of what the plane has cut, then forgets the count for the next storey. */
export function capMaterial(furniture: boolean): ShaderMaterial {
  const tone = new Color(furniture ? CUT_ITEM_TONE : CUT_TONE).convertLinearToSRGB()
  return make(shaders.shape, { uTone: { value: new Vector4(tone.r, tone.g, tone.b, 1) } }, cap)
}

/** Lays a cap of this size in the plane that cuts, in front of `middle`. */
export function layCap(mesh: Mesh, [x, y, z, w]: CutPlane, middle: Spot3, size: number) {
  const normal = new Vector3(x, y, z)
  mesh.scale.setScalar(size)
  mesh.quaternion.setFromUnitVectors(UP, normal)
  mesh.position.set(...middle)
  mesh.position.addScaledVector(normal, w - normal.dot(mesh.position))
}
const UP = new Vector3(0, 0, 1)

/** Where the ground starts to melt into the horizon, and where it is gone. */
export type GroundEnd = IUniform<Vector2>

/** Drawn after the building, which hides most of it. As a cap, it fills the inside of the earth where a level plane has cut it. */
export function groundMaterial(shared: Shared, uGroundEnd: GroundEnd, { uCut = { value: new Vector4() }, colour = GROUND_COLOUR, isCap = false } = {}): ShaderMaterial {
  const uniforms = { ...shared, uGroundEnd, uCut, uGroundColour: { value: new Color(colour) }, uSoilColour: { value: new Color(SOIL_COLOUR) } }
  return make(shaders.ground, uniforms, isCap ? { ...cap, side: FrontSide } : {})
}

/** The cut face of the earth, lighter than that of the building. */
export function soilMaterial(shared: Shared, uGroundEnd: GroundEnd): ShaderMaterial {
  const { r, g, b } = new Color(SOIL_CUT_TONE).convertLinearToSRGB()
  return make(shaders.soil, { uExposure: shared.uExposure, uHorizon: shared.uHorizon, uSkyBall: shared.uSkyBall, uGroundEnd, uTone: { value: new Vector3(r, g, b) } }, cap)
}

/** For what is drawn over the building, such as the labels. */
export const materialOver = (shader: { vertex: string; fragment: string }, uniforms: Record<string, IUniform>) => make(shader, uniforms, over)

export const backdropMaterial = (shared: Shared) => make(shaders.backdrop, shared, { side: DoubleSide, depthWrite: false })

export function selectionMaterials(shared: Shared) {
  const accent = new Color(ACCENT)
  const srgb = accent.clone().convertLinearToSRGB()
  const uCut = { value: new Vector4() }
  return {
    uCut,
    faces: make(shaders.shape, { uCut, uTone: { value: new Vector4(srgb.r, srgb.g, srgb.b, 1).multiplyScalar(SELECTED_TINT) } }, { ...over, side: DoubleSide }),
    lines: make(shaders.line, { uCut, uWidth: { value: LINE.selected }, uLine: { value: new Vector4(srgb.r, srgb.g, srgb.b, 1) }, uPixel: shared.uPixel, uNearer: { value: LINE.nearerOnLining } }, { ...over, side: DoubleSide }),
  }
}

/** The program without a plane is faster, so the plane is part of it only while something is cut. */
export function setCut(materials: Iterable<ShaderMaterial>, on: boolean): void {
  for (const material of materials) {
    if ('CUT' in material.defines === on) continue
    if (on) material.defines.CUT = ''
    else delete material.defines.CUT
    // Solid surfaces share the pixels of the edge with the cut face behind them.
    material.alphaToCoverage = on && !material.transparent
    material.needsUpdate = true
  }
}
