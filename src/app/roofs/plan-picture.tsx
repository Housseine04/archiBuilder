import { useMemo } from 'react'
import type { Point } from '../../core/types'
import { PLAN, planOf, touched, type PlanSide } from './plan'
import { slopeText, useSlopeUnit } from './slope-unit'
import { useRoof } from './work'

const written = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`
/** An arrow down a slope, in the units of the plan. */
const ARROW = { from: 15, to: 2, barb: 5 }

/** The roof from above. One touches a side, its number or its slope to choose it. */
export function PlanPicture() {
  const { project, roof, now, part, choose } = useRoof()
  const plan = useMemo(() => planOf(project, roof, now), [project, roof, now])

  function touch(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    const { left, top, width } = event.currentTarget.getBoundingClientRect()
    const scale = PLAN.width / width
    const found = touched(plan, [(event.clientX - left) * scale, (event.clientY - top) * scale])
    choose(found === part ? null : found)
  }

  return (
    <svg className={`roof-plan${now.is === 'flat' ? ' is-flat' : ''}`} viewBox={`0 0 ${PLAN.width} ${PLAN.height}`} aria-hidden="true" onPointerUp={touch}>
      {plan.planes.filter(({ side }) => side === part).map(({ polygon }, i) => <path key={i} className="roof-plan-chosen" d={`${written(polygon.outer)}Z`} />)}
      <path className="roof-plan-edge" d={plan.edges.map(written).join('')} />
      <path className="roof-plan-line" d={plan.lines.map(written).join('')} />
      {plan.sides.map((side) => <Side key={side.index} side={side} isChosen={side.index === part} />)}
      {plan.openings.map(({ id, ring, isOut }) => <path key={id} className={`roof-plan-opening${id === part ? ' is-chosen' : ''}${isOut ? ' is-out' : ''}`} d={`${written(ring)}Z`} />)}
    </svg>
  )
}

function Side({ side: { index, points, number: [x, y], isSloped, slope, text, down, isWaiting }, isChosen }: { side: PlanSide; isChosen: boolean }) {
  const unit = useSlopeUnit()
  const at = (along: number, aside: number): Point => [text[0] + down[0] * along - down[1] * aside, text[1] + down[1] * along + down[0] * aside]
  const state = `${isSloped ? ' is-sloped' : ''}${isChosen ? ' is-chosen' : ''}${isWaiting ? ' is-waiting' : ''}`
  // Beside the arrow: on its right when it is upright, above it when it is level.
  const isUpright = Math.abs(down[1]) > Math.abs(down[0])
  const [tx, ty] = isUpright ? [text[0] + 7, text[1] + 3] : [text[0], text[1] - 7]
  return (
    <g className={`roof-side${state}`}>
      <path d={written(points)} />
      <circle cx={x} cy={y} r="12" />
      <text x={x} y={y} dy="4.5">{index + 1}</text>
      {isSloped && (
        <>
          <path className="roof-side-down" d={`${written([at(-ARROW.from, 0), at(ARROW.to + 8, 0)])}${written([at(ARROW.to + 8 - ARROW.barb, 3), at(ARROW.to + 8, 0), at(ARROW.to + 8 - ARROW.barb, -3)])}`} />
          <text className={`roof-side-slope${slope === null ? ' is-waiting' : ''}`} x={tx} y={ty} textAnchor={isUpright ? 'start' : 'middle'}>{slope === null ? '?' : slopeText(slope, unit)}</text>
        </>
      )}
    </g>
  )
}
