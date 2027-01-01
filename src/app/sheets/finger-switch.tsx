import { Sign } from '../draft/icons'

/** Without a Pencil, one finger can show places on a sheet. Two fingers still move it. */
export function FingerSwitch({ isOn, onChange }: { isOn: boolean; onChange(isOn: boolean): void }) {
  return (
    <button type="button" className="sheets-finger" role="switch" aria-checked={isOn} onClick={() => onChange(!isOn)}>
      <Sign name="finger" /><span>Tirer au doigt</span>
    </button>
  )
}
