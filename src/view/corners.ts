import {
  DepthTexture, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RedFormat, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector4,
  WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer,
} from 'three'
import { corners as shaders } from './shaders'

/** Things of this layer are measured, but throw no shadow. */
export const MEASURED = 1

/** The picture is measured at half its size. */
const PART = 0.5
/** Beyond the edges of the picture, as a part of it: a corner just outside also darkens what is inside. */
const MARGIN = 0.06

export interface Corners {
  uniforms: { uCorners: { value: WebGLRenderTarget['texture'] }; uCornersAt: { value: Vector4 } }
  /**
   * Finds where little light comes because surfaces are close together: corners, reveals, under furniture.
   * `width` and `height` are those of the picture that is about to be drawn with this camera, in real pixels.
   */
  measure(scene: Scene, camera: PerspectiveCamera, width: number, height: number, turn?: number): void
  dispose(): void
}

export function createCorners(renderer: WebGLRenderer): Corners {
  const target = (depth: boolean) => {
    const made = new WebGLRenderTarget(1, 1, { format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: depth })
    if (depth) {
      made.depthTexture = new DepthTexture(1, 1, UnsignedIntType)
      made.depthTexture.minFilter = made.depthTexture.magFilter = NearestFilter
    }
    return made
  }
  const measured = target(true)
  const rough = target(false)
  const smooth = target(false)

  const size = { value: new Vector2() }
  const uDepth = { value: measured.depthTexture }
  const uFromScreen = { value: new Matrix4() }
  const uTurn = { value: 0 }
  const uReach = { value: 0 }
  const make = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
    new ShaderMaterial({ vertexShader: shaders.vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const find = make(shaders.find, { uDepth, uSize: size, uFromScreen, uTurn, uReach })
  const soften = make(shaders.soften, { uDepth, uSize: size, uRough: { value: rough.texture }, uFromScreen })
  const plane = new PlaneGeometry(2, 2)
  const mesh = new Mesh(plane, find)
  mesh.frustumCulled = false
  const flat = new Scene()
  flat.add(mesh)
  const flatCamera = new OrthographicCamera()
  const uniforms = { uCorners: { value: smooth.texture }, uCornersAt: { value: new Vector4() } }

  return {
    uniforms,
    measure(scene, camera, width, height, turn = 0) {
      const [w, h] = [Math.ceil(width * PART * (1 + 2 * MARGIN)), Math.ceil(height * PART * (1 + 2 * MARGIN))]
      for (const each of [measured, rough, smooth]) if (each.width !== w || each.height !== h) each.setSize(w, h)
      size.value.set(w, h)
      uTurn.value = turn
      const view = camera.view?.enabled ? { ...camera.view } : null
      const whole = view ?? { fullWidth: width, fullHeight: height, offsetX: 0, offsetY: 0, width, height }
      const [mx, my] = [whole.width * MARGIN, whole.height * MARGIN]
      camera.setViewOffset(whole.fullWidth, whole.fullHeight, whole.offsetX - mx, whole.offsetY - my, whole.width + 2 * mx, whole.height + 2 * my)
      uFromScreen.value.copy(camera.projectionMatrixInverse)
      // Pixels in a metre, one metre away.
      uReach.value = (camera.projectionMatrix.elements[5]! * h) / 2
      camera.layers.enable(MEASURED)
      renderer.setRenderTarget(measured)
      renderer.render(scene, camera)
      camera.layers.disable(MEASURED)
      if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height)
      else camera.clearViewOffset()

      mesh.material = find
      renderer.setRenderTarget(rough)
      renderer.render(flat, flatCamera)
      mesh.material = soften
      renderer.setRenderTarget(smooth)
      renderer.render(flat, flatCamera)
      renderer.setRenderTarget(null)
      const scale = 1 / (1 + 2 * MARGIN)
      uniforms.uCornersAt.value.set(scale / width, scale / height, MARGIN * scale, MARGIN * scale)
    },
    dispose() {
      measured.depthTexture!.dispose()
      for (const each of [measured, rough, smooth]) each.dispose()
      for (const material of [find, soften]) material.dispose()
      plane.dispose()
    },
  }
}
