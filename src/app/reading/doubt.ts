import type { Finding, Thing } from '../../reading'
import { isUncertain, UNSURE } from './marks'

/** Why a reading is uncertain. `things` are those of its sheet: only a doubt that Claude told is given as his. Null when nothing is uncertain. */
export function doubtOf(finding: Finding, things: readonly Thing[]): string | null {
  if (!isUncertain(finding)) return null
  const { at, certainty, values } = finding
  const said = things.find((thing) => thing.at.join() === at?.join())?.certainty ?? certainty
  if (said < UNSURE) return `Claude n'en est sûr qu'à ${Math.round(said * 100)} %.`
  const least = values.find((value) => value.certainty === certainty)
  return least?.text ? `Le dessin ne mesure pas ce qui est écrit : « ${least.text} ».` : "Mesuré sur le dessin, et non écrit."
}
