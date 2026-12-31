interface ChoiceProps<T> {
  /** Says to assistive tools what is chosen. */
  label: string
  options: ReadonlyArray<{ value: T; name: string }>
  /** Null when none of the options is in use. */
  value: T | null
  onChange(value: T): void
}

/** A few options side by side, one of them in use. */
export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.name}</button>
      ))}
    </div>
  )
}
