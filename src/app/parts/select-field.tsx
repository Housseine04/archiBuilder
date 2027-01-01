import { Icon } from './icons'

interface SelectFieldProps<T extends string> {
  label: string
  /** Null when nothing is chosen. */
  value: T | null
  /** Several elements differ. */
  isMixed?: boolean
  /** Those that have a group are listed under its name. */
  options: ReadonlyArray<{ value: T; name: string; group?: string }>
  /** What is written while nothing is chosen. */
  empty?: string
  /** What else the field can be, such as « Sans finition ». */
  none?: { name: string; onChoose(): void }
  onChange(value: T): void
}

const [EMPTY, NONE] = ['', '\u0000']

export function SelectField<T extends string>({ label, value, isMixed = false, options, empty = isMixed ? 'Plusieurs' : 'À choisir', none, onChange }: SelectFieldProps<T>) {
  const isEmpty = isMixed || (value === null && !none)
  const list = (group: string | undefined) => options.filter((option) => option.group === group).map((option) => <option key={option.value} value={option.value}>{option.name}</option>)
  const groups = new Set(options.flatMap(({ group }) => group ?? []))
  const shown = isEmpty ? empty : value === null ? none!.name : options.find((option) => option.value === value)?.name
  return (
    <label className="field">
      <span>{label}</span>
      {/* A browser cuts a long value: it is written here, and the list opens over it. */}
      <span className="select">
        <span aria-hidden="true">{shown}</span>
        <Icon name="down" />
        <select aria-label={label} value={isEmpty ? EMPTY : (value ?? NONE)} onChange={(event) => (event.target.value === NONE ? none?.onChoose() : onChange(event.target.value as T))}>
          {isEmpty && <option value={EMPTY} disabled>{empty}</option>}
          {none && <option value={NONE}>{none.name}</option>}
          {list(undefined)}
          {[...groups].map((group) => <optgroup key={group} label={group}>{list(group)}</optgroup>)}
        </select>
      </span>
    </label>
  )
}
