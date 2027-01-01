import { useState } from 'react'
import { useDesk } from '../context'
import { SettingsDialog } from '../projects/settings-form'

/** Opens the one place where the north, the place, the sheets and the way to measure areas are set. */
export function SettingsLink({ children, isMain }: { children: string; isMain?: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button type="button" className={isMain ? 'button is-wide' : 'link'} onClick={() => setIsOpen(true)}>{children}</button>
      {isOpen && <SettingsDialog onClose={() => setIsOpen(false)} />}
    </>
  )
}

/** Areas have no figure until the architect says between which faces they are measured. */
export function AreaRule() {
  const isMissing = useDesk((state) => state.project.settings.areaRule === null)
  return isMissing && (
    <div className="incomplete">
      <p>Les surfaces attendent de savoir entre quelles faces les mesurer.</p>
      <SettingsLink>Choisir dans les réglages du projet</SettingsLink>
    </div>
  )
}
