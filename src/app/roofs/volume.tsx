import { useMemo, useRef, useState } from 'react'
import type { Point } from '../../core/types'
import { levelText, typeset } from '../number'
import type { RoofNow } from './built'
import { facesOf } from './faces'
import { treeOf } from './hidden'
import { numbersOn, partAt, PICTURE, START, STEP, turning, viewOf, wrapped, type Drawn, type Hold } from './view'
import { useRoof, type Part } from './work'

/** From the shade to the light. */
const TONES = { roof: ['#a9a497', '#efebe1'], wall: ['#e4e0d5', '#fffefb'], glass: ['#9fb4ad', '#c9d8d2'], chosen: ['#8fb3a2', '#cfe2d8'], pane: ['#3f7a63', '#7fb29f'] } as const

const written = (points: readonly Point[]) => points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')

/** The roof as it is now, in volume. One turns it, and touches a side or an opening to choose it. */
export function Volume() {
  const { project, roof, now, part, choose } = useRoof()
  const [azimuth, setAzimuth] = useState(wrapped(START))
  const hold = useRef<Hold | null>(null)
  const faces = useMemo(() => facesOf(project, roof, now), [project, roof, now])
  const tree = useMemo(() => treeOf(faces), [faces])
  const view = useMemo(() => viewOf(tree, faces, azimuth), [tree, faces, azimuth])
  const numbers = useMemo(() => numbersOn(view, faces, roof, azimuth), [view, faces, roof, azimuth])
  if (now.is === 'waiting') return <p className="incomplete" role="status">{typeset(`Ce toit n'a pas encore de volume : ${now.reason}.`)}</p>

  function release(event: React.PointerEvent<SVGSVGElement>) {
    const held = hold.current
    hold.current = null
    if (!held || held.hasTurned) return
    const { left, top, width } = event.currentTarget.getBoundingClientRect()
    const scale = PICTURE.width / width
    const found = partAt(view, [(event.clientX - left) * scale, (event.clientY - top) * scale])
    choose(found === part ? null : found)
  }
  const turn = (by: number) => setAzimuth((before) => wrapped(before + by))

  return (
    <>
      <svg
        className="roof-volume" viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`} tabIndex={0} role="slider" aria-label="Tourner le toit"
        aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(azimuth)} aria-valuetext={`vu depuis ${Math.round(azimuth)}°`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          hold.current = { x: event.clientX, azimuth, hasTurned: false }
        }}
        onPointerMove={(event) => {
          if (!hold.current) return
          const next = turning(hold.current, event.clientX)
          hold.current = next.hold
          setAzimuth(next.azimuth)
        }}
        onPointerUp={release}
        onPointerCancel={() => { hold.current = null }}
        onKeyDown={(event) => {
          const by = { ArrowLeft: STEP, ArrowRight: -STEP }[event.key]
          if (by === undefined) return
          event.preventDefault()
          turn(by)
        }}
      >
        <Shapes drawn={view} part={part} />
        {numbers.map(({ side, at: [x, y] }) => <text key={side} className={side === part ? 'is-chosen' : undefined} x={x} y={y} dy="4.5">{side + 1}</text>)}
      </svg>
      <Heights now={now} />
    </>
  )
}

export const Shapes = ({ drawn, part = null }: { drawn: readonly Drawn[]; part?: Part }) =>
  drawn.map((one, i) => <Shape key={i} drawn={one} isChosen={part !== null && one.of === part} />)

function Shape({ drawn: { looks, light, shapes, lines }, isChosen }: { drawn: Drawn; isChosen: boolean }) {
  const colour = mixed(TONES[!isChosen ? looks : looks === 'glass' ? 'pane' : 'chosen'], light)
  return (
    <>
      <path d={shapes.map((points) => `M${written(points)}Z`).join('')} fill={colour} stroke={colour} strokeWidth={1} />
      <path className={looks === 'wall' ? 'is-wall' : undefined} d={lines.map((ends) => `M${written(ends)}`).join('')} />
    </>
  )
}

function mixed([dark, bright]: readonly [string, string], share: number): string {
  const channel = (colour: string, i: number) => Number.parseInt(colour.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `rgb(${[0, 1, 2].map((i) => Math.round(channel(dark, i) + (channel(bright, i) - channel(dark, i)) * Math.min(1, share))).join(' ')})`
}

/** The heights that follow from the slopes. */
function Heights({ now }: { now: RoofNow }) {
  if (now.is !== 'built') return null
  const { lines } = now.made
  const heights = (some: typeof lines) => some.flatMap(({ from, to }) => [from[2], to[2]])
  const [ridges, eaves] = [lines.filter(({ kind }) => kind === 'ridge'), lines.filter(({ kind }) => kind === 'eaves')]
  return (
    <p className="roof-heights">
      <span>{ridges.length > 0 ? 'Faîtage' : 'Point haut'} <strong>{levelText(Math.max(...heights(lines)))}</strong></span>
      {eaves.length > 0 && <span>Égout <strong>{levelText(Math.min(...heights(eaves)))}</strong></span>}
    </p>
  )
}
