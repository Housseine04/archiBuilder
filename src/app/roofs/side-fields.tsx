import { metres } from '../../core/french'
import { segmentsOf } from '../../core/path'
import type { Field, Param, Roof } from '../../core/types'
import { sidesOf } from '../../edit/roofs'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { changesOf, UNKNOWN, withAt } from './changes'
import { ProfilePicture } from './profile-picture'
import { NAMES } from './side-names'
import { ValueField } from './value-field'
import { useRoof } from './work'

const NO_OVERHANG = { name: 'aucun', action: 'Sans débord' }

/** The sides of the roof to choose from, and the values of the one that is chosen, or of all of them at once. */
export function SideFields() {
  const { roof, part, choose } = useRoof()
  const sides = sidesOf(roof)
  const side = typeof part === 'number' ? sides[part] : undefined
  const lengths = [roof.outline, ...roof.holes].flatMap((path) => segmentsOf(path, true).map(({ length }) => length))
  return (
    <>
      <div className="roof-chips" role="group" aria-label="Côtés du toit">
        <button type="button" aria-pressed={!side} onClick={() => choose(null)}>Tous</button>
        {sides.map(({ index }) => <button key={index} type="button" aria-label={`Côté ${index + 1}`} aria-pressed={index === part} onClick={() => choose(index)}>{index + 1}</button>)}
      </div>
      {side ? <OneSide key={side.index} side={side.index} length={lengths[side.index]!} /> : <AllSides />}
    </>
  )
}

/** What the sides have in common: a value typed here goes to all those that have one. */
function AllSides() {
  const { roof } = useRoof()
  const all = sidesOf(roof).map(({ index }) => index)
  const sloped = all.filter((side) => roof.slopes[side])
  if (sloped.length === 0) return <p className="note is-quiet">Choisissez une forme, ou touchez un côté pour lui donner une pente.</p>
  const having = (key: 'gable' | 'upper') => all.filter((side) => roof.sides?.[side]?.[key])
  const [gables, uppers] = [having('gable'), having('upper')]
  const around = all.slice(0, roof.outline.points.length)
  const at = (sides: readonly number[], ...field: Field) => sides.map((side): Field => ['sides', side, ...field])
  // The picture shows the side that has the most to say.
  const shown = uppers[0] ?? gables[0] ?? sloped[0]!
  return (
    <>
      <ProfilePicture side={shown} />
      <ValueField label={NAMES.slope} fields={sloped.map((side) => ['slopes', side])} rule="slope" />
      {gables.length > 0 && <ValueField label={NAMES.gable} fields={at(gables, 'gable')} rule="size" />}
      {uppers.length > 0 && <UpperFields sides={uppers} />}
      <ValueField label={NAMES.overhang} fields={at(around, 'overhang')} rule="size" none={NO_OVERHANG} />
    </>
  )
}

const UpperFields = ({ sides }: { sides: readonly number[] }) => (
  <>
    <ValueField label={NAMES.height} fields={sides.map((side) => ['sides', side, 'upper', 'height'])} rule="size" />
    <ValueField label={NAMES.upper} fields={sides.map((side) => ['sides', side, 'upper', 'slope'])} rule="slope" />
  </>
)

function OneSide({ side, length }: { side: number; length: number }) {
  const { roof, run } = useRoof()
  const { tell, refusal } = useRefusal()
  const own = roof.sides?.[side]
  const isSloped = roof.slopes[side] !== undefined
  const keep = (label: string, next: Roof) => tell(run(`${label}, côté ${side + 1}`, changesOf(roof, next)))

  function toSlope() {
    keep('Versant', withAt(roof, ['slopes', side], commonSlope(roof)))
  }
  function toGable() {
    const { gable: _gable, upper: _upper, ...rest } = own ?? {}
    keep('Pignon', withAt(withAt(roof, ['slopes', side], undefined), ['sides', side], rest))
  }
  if (Object.keys(roof.slopes).length === 0) return <><button type="button" className="link" onClick={toSlope}>Donner une pente au côté {side + 1}</button>{refusal}</>
  return (
    <>
      <h3>Côté {side + 1}<span className="figure">{metres(Math.round(length * 100) / 100)}</span></h3>
      <Choice label={`Côté ${side + 1}`} options={[{ value: 'slope', name: 'Versant' }, { value: 'gable', name: 'Pignon' }]} value={isSloped ? 'slope' : 'gable'} onChange={(next) => { if ((next === 'slope') !== isSloped) (next === 'slope' ? toSlope : toGable)() }} />
      {refusal}
      <ProfilePicture side={side} />
      {isSloped && <ValueField label={NAMES.slope} fields={[['slopes', side]]} rule="slope" />}
      <ValueField label={NAMES.overhang} fields={[['sides', side, 'overhang']]} rule="size" none={NO_OVERHANG} />
      {isSloped && (
        <>
          <Switch label="Demi-croupe : pignon sous la pente" isOn={own?.gable !== undefined} onChange={(isOn) => keep(isOn ? 'Demi-croupe' : 'Sans demi-croupe', withAt(roof, ['sides', side, 'gable'], isOn ? UNKNOWN : undefined))} />
          {own?.gable && <ValueField label={NAMES.gable} fields={[['sides', side, 'gable']]} rule="size" />}
          <Switch label="Seconde pente plus haut" isOn={own?.upper !== undefined} onChange={(isOn) => keep(isOn ? 'Seconde pente' : 'Une seule pente', withAt(roof, ['sides', side, 'upper'], isOn ? { height: UNKNOWN, slope: UNKNOWN } : undefined))} />
          {own?.upper && <UpperFields sides={[side]} />}
        </>
      )}
    </>
  )
}

/** The slope that all the others have. A roof with several slopes does not say which one this side takes. */
function commonSlope({ slopes }: Roof): Param {
  const [first, ...others] = Object.values(slopes)
  return first && others.every((one) => JSON.stringify(one) === JSON.stringify(first)) ? first : UNKNOWN
}
