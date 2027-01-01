import {
  Box3, Color, DepthTexture, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, OrthographicCamera, RedFormat, UnsignedIntType, UnsignedShortType,
  Vector2, Vector3, Vector4, WebGLRenderTarget, type Scene, type TextureDataType, type WebGLRenderer,
} from 'three'
import type { Spot3 } from './frame'
import { SKY, SKY_ACROSS, SKY_DOWN } from './shaders'

const SUN_PIXELS = 3072
const SKY_PIXELS = 512
/** Directions of the sky worked out again in one picture, so that no picture takes long. */
const SKY_AT_ONCE = 5
/** Half the width of the sun in a soft image, wider than the real one. In radians. */
const SOFT_SUN = 0.012
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/** The light used while the real sun is unknown: from the front left, high enough to show every relief. */
const NEUTRAL_SUN: Spot3 = [-0.46, -0.62, 0.64]

interface Mood {
  to: Spot3
  sun: Color
  sky: Color
  earth: Color
  inner: Color
  zenith: Color
  horizon: Color
}

const tone = (r: number, g: number, b: number, by = 1) => new Color(r * by, g * by, b * by)

const NEUTRAL_MOOD: Mood = {
  to: NEUTRAL_SUN,
  sun: tone(1, 0.965, 0.91, 1.95),
  sky: tone(0.93, 0.98, 1.06, 0.95),
  earth: tone(1, 0.97, 0.92, 0.5),
  inner: tone(1, 0.975, 0.94, 0.33),
  zenith: tone(0.72, 0.83, 0.98, 1.05),
  horizon: tone(1, 0.985, 0.965, 1.32),
}

/** Low, the sun is warmer and weaker because it crosses more air. After sunset only a blue remainder is left. */
function moodOf(to: Spot3): Mood {
  const height = Math.asin(to[2]) * (180 / Math.PI)
  const day = smooth(-7, 14, height)
  const air = 1 / (Math.max(to[2], 0) + 0.15 * (Math.max(height, 0) + 3.885) ** -1.253)
  const through = (loss: number) => Math.exp(-loss * (air - 1)) * smooth(-0.8, 1.5, height)
  const sun = tone(through(0.05), 0.965 * through(0.105), 0.89 * through(0.2), 2.1)
  const glow = 1 - smooth(2, 28, Math.abs(height))
  const mixed = (night: Color, full: Color) => night.clone().lerp(full, day)
  return {
    to,
    sun,
    sky: mixed(tone(0.5, 0.68, 1, 0.16), tone(0.9, 0.98, 1.1, 0.92)),
    earth: mixed(tone(0.6, 0.72, 1, 0.07), tone(1, 0.97, 0.92, 0.48)),
    inner: mixed(tone(1, 0.84, 0.62, 0.34), tone(1, 0.975, 0.94, 0.33)),
    zenith: mixed(tone(0.09, 0.13, 0.27), tone(0.56, 0.74, 0.98, 1.05)),
    horizon: mixed(tone(0.2, 0.26, 0.42), tone(1, 0.985, 0.96, 1.45)).lerp(tone(1.35, 0.98, 0.72, day), glow * 0.45),
  }
}

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** The sun with its shadow, and the light of the whole sky, held back by what stands in front of it. */
export interface Light {
  uniforms: ReturnType<typeof uniformsOf>
  /** Null is the neutral light. */
  setSun(to: Spot3 | null): void
  /** What throws shadows has changed. */
  stale(): void
  /**
   * `corners` surround what throws shadows, and `aside` what else the sun reaches with the same finesse. The sky is redrawn a few directions at a time, all at once only for a
   * `whole` picture. Returns true when more remains for the next one.
   */
  update(casters: Scene, corners: readonly Spot3[], pace: 'moving' | 'still' | 'whole', aside?: readonly Spot3[]): boolean
  /** One of many slightly different lights that together make a soft one. Null returns to the usual light. */
  sample(number: number | null): void
  dispose(): void
}

function uniformsOf(sun: WebGLRenderTarget, sky: WebGLRenderTarget) {
  const vectors = () => Array.from({ length: SKY }, () => new Vector3())
  return {
    uSunTo: { value: new Vector3() },
    uSunColour: { value: new Color() },
    uSunMatrix: { value: new Matrix4() },
    uSunTexel: { value: new Vector2() },
    uSunMap: { value: sun.depthTexture },
    /** For each direction, the ball around the building when it was last drawn. */
    uSkyBall: { value: Array.from({ length: SKY }, () => new Vector4(0, 0, 0, 1)) },
    uSkyTo: { value: vectors() },
    uSkyRight: { value: vectors() },
    uSkyMap: { value: sky.depthTexture },
    uFine: { value: true },
    uSkyLight: { value: new Color() },
    uEarthLight: { value: new Color() },
    uInnerLight: { value: new Color() },
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    uEarth: { value: new Color() },
  }
}

function depthTarget(width: number, height: number, type: TextureDataType): WebGLRenderTarget {
  const depthTexture = new DepthTexture(width, height, type)
  depthTexture.compareFunction = LessEqualCompare
  depthTexture.minFilter = depthTexture.magFilter = LinearFilter
  const target = new WebGLRenderTarget(width, height, { format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture })
  target.scissorTest = true
  return target
}

export function createLight(renderer: WebGLRenderer): Light {
  const sunTarget = depthTarget(SUN_PIXELS, SUN_PIXELS, UnsignedIntType)
  const skyTarget = depthTarget(SKY_PIXELS * SKY_ACROSS, SKY_PIXELS * SKY_DOWN, UnsignedShortType)
  // The first pictures read these maps before anything is drawn in them.
  for (const target of [sunTarget, skyTarget]) renderer.initRenderTarget(target)
  const uniforms = uniformsOf(sunTarget, skyTarget)
  const camera = new OrthographicCamera()
  camera.matrixAutoUpdate = false
  let mood = NEUTRAL_MOOD
  let sunStale = true
  let skyStale = SKY
  let skyNext = 0
  /** False while the maps hold nothing for the present directions. */
  let lit = false
  /** So many lights add up to an even one, however roughly each is worked out. */
  let isSample = false

  function aim(to: Vector3, right: Vector3, centre: Vector3, reach: { left: number; right: number; top: number; bottom: number; depth: number }) {
    const up = new Vector3().crossVectors(to, right)
    camera.matrix.makeBasis(right, up, to).setPosition(centre)
    camera.matrixWorldNeedsUpdate = true
    Object.assign(camera, { left: reach.left, right: reach.right, top: reach.top, bottom: reach.bottom, near: 0, far: reach.depth })
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  function drawSun(casters: Scene, corners: readonly Spot3[]) {
    const to = uniforms.uSunTo.value
    const right = beside(to)
    const up = new Vector3().crossVectors(to, right)
    const low = new Vector3(Infinity, Infinity, Infinity)
    const high = new Vector3(-Infinity, -Infinity, -Infinity)
    const at = new Vector3()
    for (const corner of corners) {
      at.set(...corner)
      at.set(at.dot(right), at.dot(up), at.dot(to))
      low.min(at)
      high.max(at)
    }
    const size = Math.max(high.x - low.x, high.y - low.y, 1) * 1.02
    const depth = high.z - low.z + 0.2
    const centre = right.clone().multiplyScalar((low.x + high.x) / 2).addScaledVector(up, (low.y + high.y) / 2).addScaledVector(to, high.z + 0.1)
    aim(to, right, centre, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2, depth })
    uniforms.uSunMatrix.value.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
    uniforms.uSunTexel.value.set(1 / SUN_PIXELS, size / SUN_PIXELS)
    renderer.setRenderTarget(sunTarget)
    renderer.render(casters, camera)
  }

  function drawSky(casters: Scene, corners: readonly Spot3[], i: number) {
    const box = new Box3().setFromPoints(corners.map((corner) => new Vector3(...corner)))
    const centre = box.getCenter(new Vector3())
    const reach = box.getSize(new Vector3()).length() / 2 + 0.1
    uniforms.uSkyBall.value[i]!.set(centre.x, centre.y, centre.z, reach)
    const to = uniforms.uSkyTo.value[i]!
    const corner = [(i % SKY_ACROSS) * SKY_PIXELS, Math.floor(i / SKY_ACROSS) * SKY_PIXELS, SKY_PIXELS, SKY_PIXELS] as const
    skyTarget.viewport.set(...corner)
    skyTarget.scissor.set(...corner)
    aim(to, uniforms.uSkyRight.value[i]!, centre.addScaledVector(to, reach), { left: -reach, right: reach, top: reach, bottom: -reach, depth: 2 * reach })
    renderer.setRenderTarget(skyTarget)
    renderer.render(casters, camera)
  }

  /** `shift` between 0 and 1 moves the directions, so that each sample sees other parts of the sky. */
  function aimSky(turn: number, shift: number) {
    for (let i = 0; i < SKY; i++) {
      const z = 1 - (i + shift) / SKY
      const flat = Math.sqrt(1 - z * z)
      const to = uniforms.uSkyTo.value[i]!.set(flat * Math.cos(i * GOLDEN + turn), flat * Math.sin(i * GOLDEN + turn), z)
      uniforms.uSkyRight.value[i]!.copy(beside(to))
    }
    skyStale = SKY
    lit = false
  }

  function apply() {
    uniforms.uSunTo.value.set(...mood.to).normalize()
    uniforms.uSunColour.value.copy(mood.sun)
    uniforms.uSkyLight.value.copy(mood.sky)
    uniforms.uEarthLight.value.copy(mood.earth)
    uniforms.uInnerLight.value.copy(mood.inner)
    uniforms.uZenith.value.copy(mood.zenith)
    uniforms.uHorizon.value.copy(mood.horizon)
    uniforms.uEarth.value.copy(mood.earth).multiplyScalar(0.9)
    sunStale = true
  }

  apply()
  aimSky(0, 0.5)

  return {
    uniforms,
    setSun(to) {
      mood = to ? moodOf(to) : NEUTRAL_MOOD
      apply()
    },
    stale() {
      sunStale = true
      skyStale = SKY
    },
    update(casters, corners, pace, aside = []) {
      uniforms.uFine.value = pace !== 'moving' && !isSample
      if (corners.length === 0 || (!sunStale && skyStale === 0)) return false
      if (sunStale && mood.to[2] > 0) drawSun(casters, [...corners, ...aside])
      sunStale = false
      for (let n = Math.min(skyStale, pace === 'whole' || !lit ? SKY : SKY_AT_ONCE); n > 0; n--, skyStale--) {
        drawSky(casters, corners, skyNext)
        skyNext = (skyNext + 1) % SKY
      }
      lit = true
      renderer.setRenderTarget(null)
      return skyStale > 0
    },
    sample(number) {
      isSample = number !== null
      if (number === null) {
        apply()
        return aimSky(0, 0.5)
      }
      const [a, b, c] = [part(number, 0.7549), part(number, 0.5698), part(number, 0.6180)]
      const to = uniforms.uSunTo.value.set(...mood.to).normalize()
      const right = beside(to)
      const up = new Vector3().crossVectors(to, right)
      const wide = SOFT_SUN * Math.sqrt(a)
      to.addScaledVector(right, wide * Math.cos(b * 2 * Math.PI)).addScaledVector(up, wide * Math.sin(b * 2 * Math.PI)).normalize()
      sunStale = true
      aimSky(b * 2 * Math.PI, c)
    },
    dispose() {
      for (const target of [sunTarget, skyTarget]) {
        target.depthTexture!.dispose()
        target.dispose()
      }
    },
  }
}

/** Evenly spread numbers between 0 and 1. */
const part = (number: number, step: number) => (0.5 + number * step) % 1

const beside = (to: Vector3) => (Math.abs(to.z) > 0.9999 ? new Vector3(1, 0, 0) : new Vector3(-to.y, to.x, 0).normalize())
