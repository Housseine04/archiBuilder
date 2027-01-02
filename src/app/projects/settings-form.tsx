import { useState } from 'react'
import { facadesRenamed } from '../../edit/start'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { isWaiting } from '../parts/waiting'
import { AreaField, changesOf, draftOf, keepEnter, MapPlace, merged, NorthField, PlaceFields, settingsOf, SheetFields, type SettingsDraft } from './settings-fields'

/** Everything that was asked about the project when it started, to be changed at any time, in one step. */
export function SettingsDialog({ onClose }: { onClose(): void }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { settings } = project
  const [opened] = useState(() => draftOf(settings))
  const [changed, setChanged] = useState(opened)
  const draft = merged(opened, changed, draftOf(settings))
  const [refusal, setRefusal] = useState<string | null>(null)
  const change = (next: Partial<SettingsDraft>) => {
    setChanged((before) => ({ ...before, ...next }))
    setRefusal(null)
  }

  function save() {
    const next = settingsOf(draft, settings)
    const commands = typeof next === 'string' ? [] : [...changesOf(settings, next), ...facadesRenamed(project, next.north)]
    const reason = typeof next === 'string' ? next : commands.length > 0 ? desk.run('Réglages du projet', commands) : null
    setRefusal(reason)
    if (!reason) onClose()
  }

  return (
    <Dialog title="Réglages du projet" isWide onClose={onClose}>
      <form className="settings" autoComplete="off" onKeyDown={keepEnter} onSubmit={(event) => { event.preventDefault(); if (!isWaiting(event.currentTarget)) save() }}>
        <div className="settings-columns">
          <section><SheetFields value={draft} onChange={change} /></section>
          <section>
            <AreaField value={draft} onChange={change} />
            <NorthField value={draft} onChange={change} project={project} />
            {settings.around ? <MapPlace location={settings.location} /> : <PlaceFields value={draft} onChange={change} />}
          </section>
        </div>
        {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={onClose}>Annuler</button>
          <button type="submit" className="button is-main">Enregistrer</button>
        </div>
      </form>
    </Dialog>
  )
}
