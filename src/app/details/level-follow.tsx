import type { Element, Field, Height, Id } from '../../core/types'
import { fieldOf } from '../../core/put'
import { known } from '../../core/values'
import { levelText } from '../number'
import { common } from '../panels/common'
import { SelectField } from '../parts/select-field'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'
import { Figure } from './figure'

interface LevelFollowProps {
  detail: Detail
  /** Where the height stands. It may not be there yet. */
  field: Field
  label: string
  onLevel(height: Height): string | null
}

/** A height that goes with a level: which one, and how far above it. */
export function LevelFollow({ detail, field, label, onLevel }: LevelFollowProps) {
  const { tell, refusal } = useRefusal()
  const height = common<Element, Height | null>(detail.elements, (element) => (fieldOf(element, field) as Height | undefined) ?? null)
  const levels = Object.values(detail.project.levels).map(({ id, name, elevation }) => ({ id, name, at: known(elevation) }))
    .sort((a, b) => (b.at ?? Infinity) - (a.at ?? Infinity))
  const offset = height?.value?.offset
  return (
    <>
      <SelectField
        label={label} value={height?.value?.level ?? null} isMixed={!height} empty={height ? 'Quel niveau ?' : 'Plusieurs'}
        options={levels.map(({ id, name, at }) => ({ value: id, name: at === undefined ? name : `${name} ${levelText(at)}` }))}
        onChange={(level: Id) => tell(onLevel({ level, ...(offset && { offset }) }))}
      />
      {height?.value && <Figure detail={detail} field={[...field, 'offset']} label="Au-dessus du niveau" rule="distance" isOptional />}
      {refusal}
    </>
  )
}
