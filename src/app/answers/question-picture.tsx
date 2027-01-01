import { useId } from 'react'
import type { Point } from '../../core/types'
import { PAPER } from './constants'
import type { Picture } from './picture'

/** The drawing of a question. Its figures are also said in words beside it. */
export function QuestionPicture({ picture }: { picture: Picture }) {
  const head = useId()
  const { width, height, still, gaps, lines, asked, was, now, newLines, apart, dims, arrows, names } = picture
  return (
    <svg className="answers-picture" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <marker id={head} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" /></marker>
      <path className="is-apart" d={apart} />
      <path className="is-line" d={lines} />
      <path className="is-still" d={still} />
      <path className="is-now" d={now} />
      <path className="is-gap" d={gaps} />
      <path className="is-asked" d={asked} />
      <path className="is-new" d={newLines} />
      <path className="is-was" d={was} />
      {names.map(({ at: [x, y], text, anchor, tone }, i) => <text key={i} className={`is-${tone}`} x={x} y={y} textAnchor={anchor}>{text}</text>)}
      {dims.map(({ from, to, text, feet, isQuiet }, i) => (
        <g key={i} className={isQuiet ? 'is-dim is-quiet' : 'is-dim'}>
          <path d={`${feet.map(([a, b]) => line(a, b)).join('')}`} className="is-foot" />
          <path d={`${line(from, to)}${tick(from)}${tick(to)}`} />
          <Figure from={from} to={to} text={text} width={width} />
        </g>
      ))}
      {arrows.map(({ at, towards: [dx, dy], text }, i) => {
        const on = (part: number): Point => [at[0] + (dx * part * PAPER.arrow) / 2, at[1] + (dy * part * PAPER.arrow) / 2]
        return (
          <g key={i} className="is-arrow">
            <path className="is-clear" d={line(on(-1.2), on(1.2))} />
            <path d={line(on(-1), on(1))} markerEnd={`url(#${head})`} />
            <ArrowText at={at} across={Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0} text={text} width={width} />
          </g>
        )
      })}
    </svg>
  )
}

const line = ([ax, ay]: Point, [bx, by]: Point) => `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`
/** The short stroke at each end of a dimension. */
const tick = ([x, y]: Point) => `M${(x - 4).toFixed(1)} ${(y + 4).toFixed(1)}l8 -8`

/** In front of an arrow that lies flat, and beside one that stands. On the other side when it would leave the picture. */
function ArrowText({ at: [x, y], across, text, width }: { at: Point; across: number; text: string; width: number }) {
  const room = PAPER.arrow / 2 + PAPER.text
  const side = across === 0 ? (x + room > width ? -1 : 1) : x + across * room > width || x + across * room < 0 ? -across : across
  const from = x + side * (across === 0 ? 10 : PAPER.arrow / 2 + 6)
  const wide = text.length * PAPER.letter
  return (
    <>
      <rect x={(side > 0 ? from : from - wide) - 3} y={y - 9} width={wide + 6} height={18} />
      <text x={from} y={y + 5} textAnchor={side > 0 ? 'start' : 'end'}>{text}</text>
    </>
  )
}

/** Above a figure that lies flat, and beside one that stands. */
function Figure({ from: [ax, ay], to: [bx, by], text, width }: { from: Point; to: Point; text: string; width: number }) {
  const isUpright = Math.abs(by - ay) > Math.abs(bx - ax)
  const [x, y] = [(ax + bx) / 2, (ay + by) / 2]
  const isLate = x > width - PAPER.text
  return isUpright
    ? <text x={x + (isLate ? -9 : 9)} y={y + 5} textAnchor={isLate ? 'end' : 'start'}>{text}</text>
    : <text x={x} y={y - 8} textAnchor="middle">{text}</text>
}
