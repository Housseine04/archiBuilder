import { useMemo } from 'react'
import { buildRoof } from '../../roofs/build'
import type { Point, RoofDormer, RoofOpening } from '../../core/types'
import type { RoofForm } from '../../roofs/types'
import { written as figure } from '../number'
import { FRONT, frontOf, type FrontName } from './dormer-front'
import { builtFaces } from './faces'
import { treeOf } from './hidden'
import { Measure } from './measure'
import type { DormerRoof } from './openings'
import { SHEET, sheetOf } from './slope-sheet'
import { PICTURE, viewOf } from './view'
import { Shapes } from './volume'
import { useRoof } from './work'

const line = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`
const ring = (points: readonly Point[]) => `${line(points)}Z`
const text = (value: number | null) => (value === null ? null : figure(value, 'm'))

/** An opening in its slope, seen square to it from outside. */
export function SlopePicture({ opening }: { opening: RoofOpening }) {
  const { project, roof, now } = useRoof()
  const sheet = useMemo(() => sheetOf(project, roof, now, opening), [project, roof, now, opening])
  if (!sheet) return null
  const { position, up, width, length } = sheet.measures
  return (
    <svg className="roof-sheet" viewBox={`0 0 ${SHEET.width} ${SHEET.height}`} aria-hidden="true">
      <path className="roof-sheet-slope" d={sheet.slopes.map(ring).join('')} />
      <path className="roof-sheet-base" d={line(sheet.base)} />
      <path className="roof-sheet-other" d={sheet.others.map(ring).join('')} />
      <path className={`roof-sheet-own${sheet.isWaiting ? ' is-waiting' : ''}`} d={ring(sheet.own)} />
      <Measure {...position} name={PLACES.position} text={text(position.value)} />
      <Measure {...up} name={PLACES.up} text={text(up.value)} side="right" />
      <Measure {...width} name={PLACES.width} text={text(width.value)} />
      {opening.kind === 'window' && <Measure {...length} name={PLACES.length} text={text(length.value)} side="right" />}
    </svg>
  )
}

/** The values of every opening, in the same words in its fields and in its picture. */
export const PLACES = { position: 'Du début du côté', up: 'Du bord, dans la pente', width: 'Largeur', length: 'Longueur' } as const

export const FRONTS: Record<FrontName, string> = {
  width: PLACES.width, height: 'Hauteur', walls: 'Épaisseur des murs', position: 'Depuis la gauche', sill: 'Allège', opening: 'Largeur de la fenêtre', tall: 'Hauteur de la fenêtre',
}

/** The front of a dormer: its walls and its roof, or the window in it. */
export function FrontPicture({ dormer, shows }: { dormer: RoofDormer; shows: 'walls' | 'window' }) {
  const { project } = useRoof()
  const { face, cheeks, roof, window, bars, waiting, measures } = frontOf(project, dormer)
  const names = (shows === 'walls' ? ['width', 'height', 'walls'] : ['position', 'sill', 'opening', 'tall']) satisfies FrontName[]
  const isWaiting = (some: readonly FrontName[]) => (some.some((name) => waiting.has(name)) ? ' is-waiting' : '')
  return (
    <svg className="roof-sheet" viewBox={`0 0 ${FRONT.width} ${FRONT.height}`} aria-hidden="true">
      <path className={`roof-front${isWaiting(['width', 'height'])}`} d={ring(face)} />
      {shows === 'walls' && <path className="roof-front-walls" d={cheeks.map(ring).join('')} />}
      <path className="roof-front-roof" d={line(roof)} />
      {window && (
        <>
          <path className={`roof-front-window${isWaiting(['position', 'sill', 'opening', 'tall'])}`} d={ring(window)} />
          <path className="roof-front-bars" d={bars.map(line).join('')} />
        </>
      )}
      {names.map((name) => (
        <Measure key={name} {...measures[name]} name={FRONTS[name]} text={text(measures[name].value)} side={name === 'width' || name === 'sill' || name === 'tall' ? 'right' : 'left'} />
      ))}
    </svg>
  )
}

/** The slope and the dormer of the small pictures: nothing of them is ever given to a building. */
const SAMPLE = { length: 6, width: 5, slope: 50, depth: 0.15, azimuth: 318 }
const DORMER = { id: 'sample', name: '', side: 0, position: 1.5, up: 1.2, width: 2.4, height: 1.9, walls: 0.15, overhang: 0.15 }
const SLOPES: Record<DormerRoof, { front: number | null; sides: number | null }> = {
  flat: { front: null, sides: null }, front: { front: 18, sides: null }, sides: { front: null, sides: 42 }, hipped: { front: 42, sides: 42 },
}

export function DormerRoofPicture({ kind }: { kind: DormerRoof }) {
  const drawn = useMemo(() => {
    const { length, width, slope, depth, azimuth } = SAMPLE
    const gable = { slope: null, overhang: 0, gable: 0, upper: null }
    const form: RoofForm = {
      rings: [{ points: [[0, 0], [length, 0], [length, width], [0, width]], sides: [0, 1, 2, 3] }], sides: new Map([gable, gable, gable, gable].map((side, i) => [i, i === 0 ? { ...side, slope } : side])),
      top: 0, flatAbove: null, eaves: 'plumb', layers: [depth], windows: [], dormers: [{ ...DORMER, ...SLOPES[kind] }],
    }
    const built = buildRoof(form)
    const faces = built.ok ? builtFaces(built.made) : []
    return viewOf(treeOf(faces), faces, azimuth)
  }, [kind])
  return <svg className="roof-volume is-small" viewBox={`84 50 ${PICTURE.width / 2} ${PICTURE.height / 2}`} aria-hidden="true"><Shapes drawn={drawn} /></svg>
}
