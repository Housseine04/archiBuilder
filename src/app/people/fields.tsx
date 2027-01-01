import { CUTS, personOf, SKINS, TONES, type PersonChoice } from '../../library/people'
import { ColourField } from '../parts/colour-field'
import { SelectField } from '../parts/select-field'
import { garmentsOf, withColour, withLook } from './choice'
import './people.css'

/** Quiet colours that go together and with a building. */
const PALETTE = [
  { colour: '#e0d8c8', name: 'Craie' }, { colour: '#c39a4b', name: 'Ocre' }, { colour: '#a9705a', name: 'Terre cuite' },
  { colour: '#7f8b7d', name: 'Sauge' }, { colour: '#4d6370', name: 'Ardoise' }, { colour: '#2f343a', name: 'Encre' },
]

interface PersonFieldsProps {
  choice: PersonChoice
  /** Told once for each choice: one step to undo. */
  onChange(choice: PersonChoice): void
}

/** The build, the skin, the hair and the clothes of one person. */
export function PersonFields({ choice, onChange }: PersonFieldsProps) {
  const person = personOf(choice.model)
  if (!person) return null
  const look = person.look(choice.variant)
  return (
    <div className="people-fields">
      <SelectField label="Personne" value={look.build} options={person.variants.map(({ id, name }) => ({ value: id, name }))} onChange={(build) => onChange(withLook(choice, { build }))} />
      <SelectField label="Cheveux" value={look.cut} options={CUTS.map(({ id, name }) => ({ value: id, name }))} onChange={(cut) => onChange(withLook(choice, { cut }))} />
      <Swatches label="Couleur des cheveux" value={look.tone} options={TONES.map(({ id, ...one }) => ({ ...one, value: id }))} onChange={(tone) => onChange(withLook(choice, { tone }))} />
      <Swatches label="Peau" value={look.skin} options={SKINS.map(({ id, ...one }) => ({ ...one, value: id }))} onChange={(skin) => onChange(withLook(choice, { skin }))} />
      {garmentsOf(choice).map(({ part, name, colour, usual }) => {
        const options = [{ value: usual, colour: usual, name: "Couleur d'origine" }, ...PALETTE.filter((one) => one.colour !== usual).map((one) => ({ ...one, value: one.colour }))]
        const isOther = options.every(({ value }) => value !== colour)
        return (
          <Swatches key={part} label={name} value={colour} options={options} onChange={(next) => onChange(withColour(choice, part, next === usual ? undefined : next))}>
            <ColourField label={`Autre couleur : ${name}`} value={isOther ? colour : null} onChange={(next) => onChange(withColour(choice, part, next))} />
          </Swatches>
        )
      })}
    </div>
  )
}

interface SwatchesProps<T extends string> {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; name: string; colour: string }>
  onChange(value: T): void
  children?: React.ReactNode
}

function Swatches<T extends string>({ label, value, options, onChange, children }: SwatchesProps<T>) {
  return (
    <div className="people-row" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="people-swatches">
        {options.map((option) => (
          <button key={option.value} type="button" aria-label={option.name} title={option.name} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            <i style={{ background: option.colour }} />
          </button>
        ))}
        {children}
      </div>
    </div>
  )
}
