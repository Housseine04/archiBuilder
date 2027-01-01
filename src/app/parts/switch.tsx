interface SwitchProps {
  label: string
  /** Null when several elements differ. */
  isOn: boolean | null
  onChange(isOn: boolean): void
}

export function Switch({ label, isOn, onChange }: SwitchProps) {
  return (
    <button type="button" className="switch" role={isOn === null ? 'checkbox' : 'switch'} aria-checked={isOn ?? 'mixed'} onClick={() => onChange(!isOn)}>
      <span>{label}</span>
      <span className="switch-track" aria-hidden="true"><span /></span>
    </button>
  )
}
