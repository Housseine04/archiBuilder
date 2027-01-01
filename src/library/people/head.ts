import { loft, type Mesh, type Spot } from '../mesh'
import { ring, type Detail, type Girth } from './flesh'
import { frame, place, type Frame } from './space'
import type { Cut } from './types'

/**
 * A section of the head, for a head of size 1 from the chin to the top. `at` is its middle: to the back, and up from the
 * base of the neck. `raised` lifts its front by some degrees. `narrow` is how much the front is narrower than the back.
 */
interface Section { at: readonly [back: number, up: number]; raised: number; girth: Girth; narrow?: number }

function section(base: Frame, size: number, { at: [back, up], raised, girth: [wide, deep], narrow = 0 }: Section, sides: number): Spot[] {
  const own = frame([0, back, up], [-raised])
  return ring({ at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, [1, 1], sides).map(([x, y]) => {
    const [a, b, c] = place(own, [x * wide * (1 - narrow * (0.5 - y / 2)), y * deep, 0])
    return place(base, [a * size, b * size, c * size])
  })
}

/** From the forehead down to the nape. The face is in front of it, the hair behind. */
const HAIRLINE: Section = { at: [-0.085, 0.625], raised: 40, girth: [0.325, 0.475] }

/** The neck and the head, without a face, up to the line of the hair. `at` is the base of the neck. */
export function head(at: Frame, size: number, neck: number, { trunk: sides, limb }: Detail): Mesh {
  const inCollar: Section = { at: [0.01, -0.2], raised: 0, girth: [(neck * 1.12) / size, (neck * 1.05) / size] }
  const sections: Section[] = [
    { at: [-0.02, 0.2], raised: 4, girth: [neck / size, (neck * 1.12) / size] },
    { at: [-0.1, 0.27], raised: 0, girth: [0.265, 0.315], narrow: 0.45 },
    { at: [-0.1, 0.45], raised: 20, girth: [0.325, 0.385], narrow: 0.28 },
    { ...HAIRLINE, narrow: 0.12 },
  ]
  return loft([...(limb > 5 ? [inCollar] : []), ...sections].map((one) => section(at, size, one, sides)))
}

/** How thick each cut is over the head. */
const THICK: Record<Cut, number> = { short: 1.03, bob: 1.07, long: 1.05, bun: 1.02, curly: 1.17, shaved: 0.99 }

/** What hangs below the line of the hair, or stands out of it, from its lowest section. */
const LOOSE: Partial<Record<Cut, Section[]>> = {
  bob: [{ at: [0.1, 0.1], raised: -4, girth: [0.345, 0.285] }, { at: [0.08, 0.66], raised: 6, girth: [0.365, 0.35] }],
  long: [
    { at: [0.3, -0.5], raised: 4, girth: [0.25, 0.07] }, { at: [0.24, 0.02], raised: 8, girth: [0.32, 0.14] },
    { at: [0.1, 0.62], raised: 6, girth: [0.35, 0.33] },
  ],
}

export function hair(at: Frame, size: number, cut: Cut, { trunk: sides, limb }: Detail): Mesh[] {
  const thick = THICK[cut]
  const angle = (HAIRLINE.raised * Math.PI) / 180
  const behind = (out: number) => [HAIRLINE.at[0] + out * thick * Math.sin(angle), HAIRLINE.at[1] + out * thick * Math.cos(angle)] as const
  const slice = (out: number, wide: number, deep: number, narrow = 0) =>
    section(at, size, { at: behind(out), raised: HAIRLINE.raised, girth: [wide * thick, deep * thick], narrow }, sides)
  const tip = ([back, up]: readonly [number, number]): Spot[] => [place(at, [0, back * size, up * size])]
  const loose = LOOSE[cut]
  return [
    loft([slice(-0.01, 0.33, 0.48, 0.1), slice(0.18, 0.35, 0.465), ...(limb > 5 ? [slice(0.37, 0.265, 0.34)] : []), tip(behind(0.5))]),
    ...(loose ? [loft(loose.map((one) => section(at, size, one, limb)))] : []),
    ...(cut === 'bun' ? [loft([tip([0.26, 0.72]), ...[[0.36, 0.8, 0.125], [0.47, 0.87, 0.125]].map(([back = 0, up = 0, girth = 0]) =>
      section(at, size, { at: [back, up], raised: 58, girth: [girth, girth] }, 6)), tip([0.56, 0.93])])] : []),
  ]
}
