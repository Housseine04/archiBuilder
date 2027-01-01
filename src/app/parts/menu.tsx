import { useId } from 'react'
import { Icon } from './icons'

interface MenuProps {
  /** What the button is for, such as "Actions sur Villa". */
  label: string
  actions: ReadonlyArray<{ name: string; onChoose(): void }>
}

/** A button with three dots, and what can be done. */
export function Menu({ label, actions }: MenuProps) {
  const id = useId()
  const anchor = `--${id.replace(/\W/g, '')}`
  return (
    <>
      <button type="button" className="icon-button" aria-label={label} popoverTarget={id} style={{ anchorName: anchor }}><Icon name="more" /></button>
      <div id={id} className="menu is-anchored" popover="auto" style={{ positionAnchor: anchor }}>
        {actions.map(({ name, onChoose }) => (
          <button key={name} type="button" popoverTarget={id} popoverTargetAction="hide" onClick={onChoose}>{name}</button>
        ))}
      </div>
    </>
  )
}
