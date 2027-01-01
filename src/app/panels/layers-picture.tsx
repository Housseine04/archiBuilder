import { useId } from 'react'
import type { Assembly, Layer, Project } from '../../core/types'
import { find, resolve } from '../../core/values'
import { useDesk } from '../context'

interface LayersPictureProps {
  layers: Assembly['layers']
  /** What is on each side of it, such as "Intérieur" and "Extérieur". */
  ends: readonly [first: string, last: string]
  /** A wall is cut from left to right, a floor from top to bottom. */
  isPlate: boolean
}

/** In the units of the picture. A layer is never thinner than what the eye can find. */
const [LONG, SHORT, THIN] = [340, 76, 4]
const FILL: Record<Layer['role'], string> = { structure: '#5a5a5a', insulation: '#fffefb', cavity: '#fffefb', finish: '#dcd9d3', unknown: '#fbe6d8' }

/** How long each layer is in the picture. One that is not known yet is as thick as the others are on average. */
export function bandsOf(thicknesses: ReadonlyArray<number | undefined>, size: number): number[] {
  const known = thicknesses.filter((one) => one !== undefined)
  const usual = known.length > 0 ? known.reduce((sum, one) => sum + one, 0) / known.length : 1
  const wanted = thicknesses.map((one) => one ?? usual)
  const total = wanted.reduce((sum, one) => sum + one, 0)
  const room = size - THIN * wanted.length
  return wanted.map((one) => THIN + (room * one) / total)
}

const colourOf = (project: Project, { role, material }: Layer) =>
  (role === 'structure' || role === 'cavity' ? undefined : find(project.finishes, material ?? '')?.colour) ?? FILL[role]

/** The layers cut through, to scale. */
export function LayersPicture({ layers, ends: [first, last], isPlate }: LayersPictureProps) {
  const project = useDesk((state) => state.project)
  const pattern = useId()
  const thicknesses = layers.map(({ thickness }) => resolve(project, thickness))
  const bands = bandsOf(thicknesses, isPlate ? SHORT * 1.5 : LONG)
  const [width, height] = isPlate ? [LONG, SHORT * 1.5] : [LONG, SHORT]
  let at = 0
  return (
    <div className={`layers-picture${isPlate ? ' is-plate' : ''}`}>
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <pattern id={pattern} width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12 6 0l6 12" /></pattern>
        {layers.map((layer, i) => {
          const start = at
          at += bands[i]!
          const box = isPlate ? { x: 0, y: start, width, height: bands[i]! } : { x: start, y: 0, width: bands[i]!, height }
          const isUnknown = thicknesses[i] === undefined
          return (
            <g key={i}>
              <rect {...box} style={{ fill: isUnknown ? 'none' : colourOf(project, layer) }} className={isUnknown ? 'is-unknown' : undefined} />
              {layer.role === 'insulation' && !isUnknown && <rect {...box} style={{ fill: `url(#${pattern})` }} />}
              {isUnknown && <text x={box.x + box.width / 2} y={box.y + box.height / 2} dy="5">?</text>}
            </g>
          )
        })}
      </svg>
      <div className="layers-ends"><span>{first}</span><span>{last}</span></div>
    </div>
  )
}
