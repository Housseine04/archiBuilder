import { metres } from '../../core/french'
import { segmentsOf } from '../../core/path'
import type { Roof } from '../../core/types'
import { Fold } from '../parts/fold'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { given } from '../sharing'
import { setAll } from './common'
import { ParamField } from './param-field'
import { useRun } from './run'

/** Room for the numbers around the outline, as a part of its size. */
const EDGE = 0.16

/** The slope that rises from each edge, with the edges numbered on a small plan. An edge without slope is a gable. */
export function RoofFields({ roof }: { roof: Roof }) {
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const edges = segmentsOf(roof.outline, true)
  const sloped = Object.keys(roof.slopes).length
  return (
    <Fold label="Pentes" summary={sloped === 0 ? 'Toit plat' : sloped === 1 ? '1 côté en pente' : `${sloped} côtés en pente`}>
      <RoofPicture roof={roof} />
      {edges.map(({ length }, i) => {
        const label = `Côté ${i + 1}, ${metres(Math.round(length * 100) / 100)}`
        return roof.slopes[i] === undefined
          ? (
            <NumberField
              key={i} label={label} value={null} unit="deg" empty="aucune" isPlain
              onChange={(value) => run(`Pente du côté ${i + 1}`, setAll('elements', [roof], ['slopes', i], given(value)))}
            />
          )
          : (
            <div key={i}>
              <ParamField places={[{ in: 'elements', id: roof.id }]} field={['slopes', i]} label={label} rule="slope" />
              <button type="button" className="link" onClick={() => tell(run(`Côté ${i + 1} sans pente`, setAll('elements', [roof], ['slopes', i], null)))}>Sans pente de ce côté</button>
            </div>
          )
      })}
      {refusal}
    </Fold>
  )
}

function RoofPicture({ roof: { outline, slopes } }: { roof: Roof }) {
  const points = outline.points.map(([x, y]) => [x, -y] as const)
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [left, top, width, height] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
  const size = Math.max(width, height)
  const edge = size * EDGE
  const centre = [left + width / 2, top + height / 2] as const
  return (
    <svg className="roof-picture" viewBox={`${left - edge} ${top - edge} ${width + 2 * edge} ${height + 2 * edge}`} aria-hidden="true">
      {points.map(([x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length]!
        const [middleX, middleY] = [(x + nextX) / 2, (y + nextY) / 2]
        const away = Math.hypot(middleX - centre[0], middleY - centre[1]) || 1
        const out = (edge * 0.55) / away
        return (
          <g key={i} className={slopes[i] === undefined ? undefined : 'is-sloped'}>
            <path d={`M${x} ${y}L${nextX} ${nextY}`} />
            <text x={middleX + (middleX - centre[0]) * out} y={middleY + (middleY - centre[1]) * out} fontSize={size * 0.075} dy={size * 0.026}>{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}
