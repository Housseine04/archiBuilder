import { useState } from 'react'
import type { Dig, DigSide, Id, Param, Project, Question } from '../../core/types'
import { resolve } from '../../core/values'
import { sideHeldBy } from '../../edit/land/new-parts'
import { valueOf } from '../../edit/land/parts'
import { gap } from '../../edit/plane'
import { written } from '../number'
import { NumberField } from '../parts/number-field'
import { Asked } from './asked'
import { HoldPicture, WellPicture } from './pictures'
import type { Run } from './run'

const HOLDS: ReadonlyArray<{ value: DigSide['hold']; name: string }> = [{ value: 'wall', name: 'Un mur' }, { value: 'slope', name: 'Un talus' }, { value: 'nothing', name: 'Rien' }]

interface SidesProps {
  project: Project
  questions: readonly Question[]
  run: Run
}

/** What holds the earth beside a yard: the same all around, or chosen for one side on its small plan. */
export function WellSides({ well, onChange, ...rest }: SidesProps & { well: Extract<Dig, { kind: 'well' }>; onChange(sides: DigSide[]): string | null }) {
  const [side, setSide] = useState<number | null>(null)
  const { outline: { points }, sides } = well
  const chosen = side !== null && side < sides.length ? [sides[side]!] : sides
  const change = (next: (before: DigSide) => DigSide) => onChange(sides.map((before, i) => (side === null || i === side ? next(before) : before)))
  return (
    <section>
      <h3>Ce qui tient la terre<span className="figure">{side === null ? 'Tous les côtés' : `Côté de ${written(gap(points[side]!, points[(side + 1) % points.length]!), 'm')}\u00a0m`}</span></h3>
      <WellPicture well={well} chosen={side} onChoose={(next) => setSide(next === side ? null : next)} />
      <p className="note is-quiet">Touchez un côté pour le régler seul.</p>
      <Hold id={well.id} sides={chosen} onChange={change} {...rest} />
    </section>
  )
}

/** One edge of a ramp. */
export const RampSide = ({ ramp, side, onChange, ...rest }: SidesProps & { ramp: Extract<Dig, { kind: 'ramp' }>; side: 'left' | 'right'; onChange(side: DigSide): string | null }) => (
  <section>
    <h3>{side === 'left' ? 'Bord gauche, en montant vers l\'arrivée' : 'Bord droit'}</h3>
    <Hold id={ramp.id} sides={[ramp[side]]} onChange={(next) => onChange(next(ramp[side]))} {...rest} />
  </section>
)

interface HoldProps extends SidesProps {
  id: Id
  sides: readonly DigSide[]
  onChange(next: (before: DigSide) => DigSide): string | null
}

/** What the sides have in common, or undefined when they differ. */
function common<T>(items: readonly T[]): T | undefined {
  return items.every((item) => JSON.stringify(item) === JSON.stringify(items[0])) ? items[0] : undefined
}

function Hold({ project, id, sides, onChange, questions, run }: HoldProps) {
  const hold = common(sides.map((side) => side.hold)) ?? null
  const kind = (of: 'wall' | 'slope') => sides.filter((side) => side.hold === of)
  const [walls, slopes] = [kind('wall'), kind('slope')]
  const valueIn = (params: readonly Param[]) => {
    const value = common(params.map((param) => resolve(project, param) ?? null))
    return { value: value ?? null, areMixed: value === undefined }
  }
  const thickness = valueIn(walls.flatMap((side) => (side.hold === 'wall' ? [side.thickness] : [])))
  const angle = valueIn(slopes.flatMap((side) => (side.hold === 'slope' ? [side.angle] : [])))
  const give = (of: 'wall' | 'slope', value: number | null) => onChange((side) => (side.hold !== of ? side : of === 'wall' ? { hold: of, thickness: valueOf(value) } : { hold: of, angle: valueOf(value) }))
  return (
    <>
      <div className="land-holds" role="group" aria-label="Ce qui tient la terre">
        {HOLDS.map(({ value, name }) => (
          <button key={value} type="button" aria-pressed={value === hold} onClick={() => { if (value !== hold) onChange(() => sideHeldBy(project, value)) }}>
            <HoldPicture hold={value} thickness={thickness.value} angle={angle.value} />
            <span>{name}</span>
          </button>
        ))}
      </div>
      {walls.length > 0 && (
        <>
          <NumberField label="Épaisseur du mur" note={thickness.areMixed ? 'Différente selon les côtés' : undefined} value={thickness.value} unit="m" isPlain={thickness.value === null} onChange={(next) => give('wall', next)} onClear={() => give('wall', null)} />
          {thickness.value === null && <Asked id={`ground:${id}:thickness`} questions={questions} run={run} />}
        </>
      )}
      {slopes.length > 0 && (
        <>
          <NumberField label="Pente du talus" note={angle.areMixed ? 'Différente selon les côtés' : "Depuis l'horizontale"} value={angle.value} unit="deg" isPlain={angle.value === null} onChange={(next) => give('slope', next)} onClear={() => give('slope', null)} />
          {angle.value === null && <Asked id={`ground:${id}:angle`} questions={questions} run={run} />}
        </>
      )}
    </>
  )
}
