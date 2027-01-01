import { contentOf } from './content'
import { zeroOf } from './ground'
import type { Element, LandHeight, Project } from './types'
import { known, resolve } from './values'

/** All that the settings say of the land. Undefined while they give nothing. */
export function landOf(project: Project): unknown {
  const { ground, groundLevel, around, north } = project.settings
  const level = known(groundLevel)
  if (!ground && level === undefined) return undefined
  return [level, contentOf(project, ground), known(zeroOf(project.settings)), around && [around.extract, around.at, resolve(project, north)]]
}

/** Whether a part of the building can stand in the earth. What begins above all that is known of the land does not. */
export function standsInEarth(project: Project): (element: Element, low: number) => boolean {
  const highest = highestLand(project)
  return ({ type }, low) => EARTHBOUND.has(type) && low < highest
}

const EARTHBOUND = new Set<Element['type']>(['wall', 'slab', 'roof', 'stair', 'pillar', 'lift', 'footing'])

/** No end while a height is missing, or when the relief of the surroundings counts as well. */
function highestLand({ settings }: Project): number {
  const { ground, groundLevel, around } = settings
  const zero = known(zeroOf(settings))
  const heightOn = ({ above, value }: LandHeight) => {
    const height = known(value)
    return above === 'zero' || height === undefined ? height : zero === undefined ? undefined : height - zero
  }
  const marks = ground?.marks.flatMap((mark) => [mark.height, ...(mark.kind === 'line' && mark.end ? [mark.end] : [])]) ?? []
  const heights = [...(groundLevel ? [known(groundLevel)] : []), ...marks.map(heightOn)]
  return (ground && around) || heights.includes(undefined) ? Infinity : Math.max(...(heights as number[]))
}
