import {
  AlwaysStencilFunc, BackSide, Color, CustomBlending, DecrementWrapStencilOp, DoubleSide, FrontSide, IncrementWrapStencilOp, NotEqualStencilFunc,
  OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector4, ZeroStencilOp, type IUniform, type ShaderMaterialParameters,
} from 'three'
import { ACCENT, CUT_ITEM_TONE, CUT_TONE, GROUND_COLOUR, INCOMPLETE, INK, LINE, MUTED_COLOUR, SELECTED_TINT } from './constants'
import type { Corners } from './corners'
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

/** Fills the inside of what the plane has cut, then forgets the count for the next storey. */
export function capMaterial(furniture: boolean): ShaderMaterial {
  const tone = new Color(furniture ? CUT_ITEM_TONE : CUT_TONE).convertLinearToSRGB()
  return make(shaders.shape, { uTone: { value: new Vector4(tone.r, tone.g, tone.b, 1) } }, {
    side: DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc, stencilFail: ZeroStencilOp, stencilZFail: ZeroStencilOp, stencilZPass: ZeroStencilOp,
  })
}

export function groundMaterial(shared: Shared): ShaderMaterial {
  return make(shaders.ground, { ...shared, uGroundColour: { value: new Color(GROUND_COLOUR) }, uGroundEnd: { value: new Vector2(1, 2) } })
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
