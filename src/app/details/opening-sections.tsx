import type { Opening, Project } from '../../core/types'
import { resolve } from '../../core/values'
import { written } from '../number'
import { AcrossSmall, figureText, Material, rect, Upwards } from './marks'
import { jambLine, type JambLine } from './jambs'
import { frameOf, SKETCH } from './sketch'
import { bandsOf, frontOf, pathDepth, thicknessOf, wallOf } from './wall-section'

/** What is drawn of the wall under a sill, and of the window over it, in metres. A sill whose sizes wait is drawn with these ones. */
const SILL = { under: 0.24, over: 0.12, out: 0.08, thickness: 0.05, air: 0.1 }
/** Parts of the thickness of the wall: the widest opening that is drawn, and the wall beside it. */
const PLAN = { widest: 1.2, beside: 0.4 }
const HEIGHT = 170

/** The names of the two sides of a wall. */
const SIDES = { true: ['Extérieur', 'Intérieur'], false: ['Face droite', 'Face gauche'] } as const

/** A section through the bottom of an opening, with the sill that comes out of the wall. */
export function SillPicture({ project, opening }: { project: Project; opening: Opening }) {
  const wall = wallOf(project, opening)
  const { ledge } = opening
  if (!wall || !ledge) return null
  const front = frontOf(project, wall)
  const bands = bandsOf(project, wall.assembly, front)
  const thickness = thicknessOf(bands)
  const [out, thick] = [resolve(project, ledge.out), resolve(project, ledge.thickness)]
  const [reach, tall] = [out ?? SILL.out, thick ?? SILL.thickness]
  const isFront = ledge.side === front
  const [face, tip] = isFront ? [0, -reach] : [thickness, thickness + reach]
  const margin = Math.max(reach, SILL.air)
  const under = Math.max(SILL.under, tall * 2)
  const frame = frameOf({ left: -margin, right: thickness + margin, low: -under, high: SILL.over }, { width: SKETCH.width, height: HEIGHT, side: SKETCH.side, above: 8, below: 24 })
  const { x, y } = frame
  const edges = [Math.min(face, tip), Math.max(face, tip)] as const
  const inner = [Math.min(face, thickness / 2), Math.max(face, thickness / 2)] as const
  const isOpen = out === undefined || thick === undefined
  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="L'appui en coupe">
      {bands.map(({ role, from, to, isOpen }, i) => <Material key={i} role={role} isOpen={isOpen} {...rect(frame, [from, to], [-under, 0])} />)}
      <path className="sketch-break" d={`M${x(0) - 8} ${y(-under)}H${x(thickness) + 8}`} />
      <rect className="sketch-sash" {...rect(frame, [thickness / 2 - 0.035, thickness / 2 + 0.035], [0, SILL.over])} />
      <rect className={`sketch-ledge${isOpen ? ' is-open' : ''}`} {...rect(frame, [Math.min(edges[0], inner[0]), Math.max(edges[1], inner[1])], [-tall, 0])} />
      <AcrossSmall from={x(face)} to={x(tip)} at={y(-tall) + 20} value={out} isUnder />
      <Upwards from={y(-tall)} to={y(0)} at={isFront ? x(tip) - 12 : x(tip) + 12} text={figureText(thick)} isOpen={thick === undefined} side={isFront ? 'left' : 'right'} />
      {SIDES[`${wall.external}`].map((name, i) => <text key={name} className={`sketch-side is-${i === 0 ? 'after' : 'before'}`} x={i === 0 ? 4 : SKETCH.width - 4} y={HEIGHT - 6}>{name}</text>)}
    </svg>
  )
}

/** The jambs of an opening in plan, with their angles. Its front is at the bottom, as one comes to it. */
export function JambPicture({ project, opening }: { project: Project; opening: Opening }) {
  const wall = wallOf(project, opening)
  if (!wall) return null
  const front = frontOf(project, wall)
  const bands = bandsOf(project, wall.assembly, front)
  const thickness = thicknessOf(bands)
  const lines = (['start', 'end'] as const).map((jamb) => jambLine(project, opening, jamb, front === 'left', thickness, pathDepth(wall, front, thickness)))
  const [left, right] = lines[0]!.side === 'left' ? [lines[0]!, lines[1]!] : [lines[1]!, lines[0]!]
  // The jambs are what the picture is about: a wide opening is drawn narrower, and never closed by them.
  const width = Math.min(resolve(project, opening.width) ?? Infinity, PLAN.widest * thickness) + Math.max(0, left.front - right.front, left.back - right.back)
  const beside = PLAN.beside * thickness + Math.max(0, -left.front, -left.back, right.front, right.back)
  const frame = frameOf({ left: -beside, right: width + beside, low: 0, high: thickness }, { width: SKETCH.width, height: HEIGHT, side: 0, above: 26, below: 32 })
  const { x, y } = frame
  const at = (line: JambLine, edge: 'front' | 'back') => x((line.side === 'left' ? 0 : width) + line[edge])
  const polygon = (line: JambLine) => {
    const end = line.side === 'left' ? 0 : SKETCH.width
    return `M${end} ${y(0)}L${at(line, 'front')} ${y(0)}L${at(line, 'back')} ${y(thickness)}L${end} ${y(thickness)}`
  }
  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="Les tableaux en plan">
      {[left, right].map((line) => (
        <g key={line.side}>
          <path className={`sketch-masonry${line.angle === undefined ? ' is-open' : ''}`} d={polygon(line)} />
          {bands.slice(1).map(({ from }) => {
            const edge = at(line, 'front') + ((at(line, 'back') - at(line, 'front')) * from) / thickness
            return <path key={from} className="sketch-layer" d={`M${line.side === 'left' ? 0 : SKETCH.width} ${y(from)}H${edge}`} />
          })}
          <AngleMark line={line} x={at(line, 'front')} y={y(0)} />
        </g>
      ))}
      <path className="sketch-window" d={`M${at(left, 'front') + (at(left, 'back') - at(left, 'front')) / 2} ${y(thickness / 2)}H${at(right, 'front') + (at(right, 'back') - at(right, 'front')) / 2}`} />
      {SIDES[`${wall.external}`].map((name, i) => <text key={name} className="sketch-side" x={SKETCH.width / 2} y={i === 0 ? HEIGHT - 8 : 16}>{name}</text>)}
    </svg>
  )
}

/** Radius of the arc of an angle, and where its figure stands, under the wall beside the corner. */
const ARC = 26
const FIGURE = { aside: 18, under: 17 }

function AngleMark({ line: { side, angle }, x, y }: { line: JambLine; x: number; y: number }) {
  const way = side === 'left' ? 1 : -1
  const turned = ((angle ?? 90) * Math.PI) / 180
  const [endX, endY] = [x + way * ARC * Math.cos(turned), y - ARC * Math.sin(turned)]
  return (
    <g className={`dimension${angle === undefined ? ' is-open' : ''}`}>
      <path d={`M${x + way * ARC} ${y}A${ARC} ${ARC} 0 0 ${side === 'left' ? 0 : 1} ${endX} ${endY}`} />
      <text x={x - way * FIGURE.aside} y={y + FIGURE.under}>{angle === undefined ? '?' : `${written(angle, 'deg')}°`}</text>
    </g>
  )
}
