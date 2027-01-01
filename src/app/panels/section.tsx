import { useRef, useState } from 'react'
import { quoted } from '../../core/french'
import type { Id, Point, SectionLine } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { planLines, PlanShape, storeyToShow, type PlanLines } from '../parts/plan-picture'
import { useRefusal } from '../parts/refusal'
import { TextField } from '../parts/text-field'
import type { Page } from './pages'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { pulled, setSection, turnSection, type SectionPart } from './view-commands'

export const sectionPage = (id: Id): Page => ({ title: (now) => now.sections[id]?.name ?? null, view: <SectionFields id={id} /> })

/** A section: its name, and its line on the plan, to be pulled. */
export function SectionFields({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const section = find(project.sections, id)
  const storey = storeyToShow(project)
  const plan = storey === null ? null : planLines(project, storey)
  if (!section) return null
  const { name } = section
  return (
    <>
      <TextField label="Nom" value={name} onChange={(text) => run(`Coupe ${quoted(text)}`, [{ do: 'set', in: 'sections', id, field: ['name'], to: text }])} />
      {plan
        ? <SectionMap section={section} plan={plan} onChange={(next) => tell(run(`${name} déplacée`, setSection(section, next)))} />
        : <p className="note">Dessinez d'abord des murs pour placer cette coupe sur un plan.</p>}
      <p className="note is-quiet">Tirez la ligne, ou un de ses bouts. Les flèches montrent vers où la coupe regarde.</p>
      <button type="button" className="link" onClick={() => tell(run(`${name} retournée`, turnSection(section)))}>Regarder de l'autre côté</button>
      {refusal}
      <RemoveLink from="sections" id={id} name={name} />
    </>
  )
}

interface SectionMapProps {
  section: SectionLine
  plan: PlanLines
  onChange(section: SectionLine): void
}

/** The box of the picture holds the plan and the line, in metres with y down. It stays still while the line is pulled. */
function frameOf({ left, top, width, height }: PlanLines, { from, to }: SectionLine) {
  const [xs, ys] = [[left, left + width, from[0], to[0]], [top, top + height, -from[1], -to[1]]]
  const [x, y, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  const edge = Math.max(right - x, bottom - y) * 0.08
  return { x: x - edge, y: y - edge, width: right - x + 2 * edge, height: bottom - y + 2 * edge }
}

function SectionMap({ section, plan, onChange }: SectionMapProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [pull, setPull] = useState<{ part: SectionPart; start: Point; now: Point; frame: ReturnType<typeof frameOf> } | null>(null)
  const frame = pull?.frame ?? frameOf(plan, section)
  const shown = pull ? pulled(section, pull.part, pull.start, pull.now) : section
  const unit = Math.max(frame.width, frame.height) / 100

  /** Where a pointer is on the plan. */
  function placeOf({ clientX, clientY }: React.PointerEvent): Point {
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return [x, -y]
  }
  const handlers = (part: SectionPart) => ({
    onPointerDown(event: React.PointerEvent<SVGElement>) {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const at = placeOf(event)
      setPull({ part, start: at, now: at, frame })
    },
    onPointerMove(event: React.PointerEvent<SVGElement>) { if (pull?.part === part) setPull({ ...pull, now: placeOf(event) }) },
    onPointerUp() {
      if (!pull) return
      setPull(null)
      onChange(shown)
    },
    onPointerCancel: () => setPull(null),
  })

  const [[fromX, fromY], [toX, toY]] = [[shown.from[0], -shown.from[1]], [shown.to[0], -shown.to[1]]] as [Point, Point]
  const turn = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI
  const line = `M${fromX} ${fromY}L${toX} ${toY}`
  return (
    <svg ref={svg} className="plan-picture section-map" viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} role="img" aria-label={`${section.name} sur le plan`}>
      <PlanShape plan={plan} />
      <path className="section-line" d={line} />
      <path className="section-touch" d={line} strokeWidth={unit * 13} {...handlers('line')} />
      {([['from', fromX, fromY], ['to', toX, toY]] as const).map(([part, x, y]) => (
        // The view looks to the left of the line: upwards in the picture, where y goes down.
        <g key={part} transform={`translate(${x} ${y}) rotate(${turn}) scale(${unit})`}>
          <path className="section-arrow" d="M0 0V-7M0 -11l-3 5.5h6z" />
          <circle className="section-end" r="2.4" />
          <circle className="section-touch" r="7" {...handlers(part)} />
        </g>
      ))}
    </svg>
  )
}
