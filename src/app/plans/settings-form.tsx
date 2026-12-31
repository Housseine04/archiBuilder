import { useState } from 'react'
import type { Command, Settings } from '../../core/types'
import { useDesk, useWorkshop } from '../context'
import { read, tooLarge, typeset, written } from '../number'
import { Choice } from '../parts/choice'

const FORMATS = (['A4', 'A3', 'A2', 'A1', 'A0'] as const).map((value) => ({ value, name: value }))
const SCALES = [20, 50, 100, 200, 250, 500]
const KINDS = [['plan', 'Plans'], ['section', 'Coupes'], ['elevation', 'Façades']] as const
const BLOCK = [['project', 'Projet'], ['client', 'Client'], ['author', 'Auteur']] as const

/** Whether something has to be chosen before the sheets can be drawn. */
export const isIncomplete = ({ sheetFormat, scales, planCut, titleBlock }: Settings) =>
  sheetFormat === null || planCut === null || titleBlock === null || Object.values(scales).includes(null)

/** What the architect decides once for every sheet. Nothing is filled in for him. */
export function SettingsForm({ onDone }: { onDone?: () => void }) {
  const { desk } = useWorkshop()
  const settings = useDesk((state) => state.project.settings)
  const [format, setFormat] = useState(settings.sheetFormat)
  const [refusal, setRefusal] = useState<string | null>(null)

  function save(form: HTMLFormElement) {
    const data = new FormData(form)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    const cut = read(text('cut'))
    if (text('cut') !== '' && cut === null) return setRefusal('La hauteur de coupe est un nombre, par exemple 1,20.')
    const excess = cut === null ? null : tooLarge(cut, 'm')
    if (excess) return setRefusal(excess)
    const scales = Object.fromEntries(KINDS.map(([kind]) => [kind, Number(text(kind)) || null]))
    const block = Object.fromEntries(BLOCK.map(([name]) => [name, text(name)]))
    const set = (field: keyof Settings, to: unknown): Command[] => (JSON.stringify(settings[field]) === JSON.stringify(to) ? [] : [{ do: 'settings', field: [field], to }])
    const commands = [...set('sheetFormat', format), ...set('scales', scales), ...set('planCut', cut), ...set('titleBlock', block['project'] ? block : null)]
    const reason = commands.length > 0 ? desk.run('Format et échelles', commands) : null
    setRefusal(reason)
    if (!reason) onDone?.()
  }

  return (
    <form className="stack" autoComplete="off" onSubmit={(event) => { event.preventDefault(); save(event.currentTarget) }}>
      <h3>Format</h3>
      <Choice<NonNullable<Settings['sheetFormat']>> label="Format des feuilles" options={FORMATS} value={format} onChange={setFormat} />
      <h3>Échelles</h3>
      {KINDS.map(([kind, name]) => (
        <label key={kind} className="field">
          <span>{name}</span>
          <select name={kind} aria-label={`Échelle des ${name.toLowerCase()}`} defaultValue={settings.scales[kind] ?? ''}>
            <option value="" disabled>À choisir</option>
            {[...new Set([...SCALES, ...(settings.scales[kind] === null ? [] : [settings.scales[kind]])])].sort((a, b) => a - b).map((scale) => <option key={scale} value={scale}>1:{scale}</option>)}
          </select>
        </label>
      ))}
      <label className="field"><span>Hauteur de coupe des plans (m)</span><input name="cut" type="text" inputMode="decimal" defaultValue={settings.planCut === null ? '' : written(settings.planCut, 'm')} /></label>
      <h3>Cartouche</h3>
      {BLOCK.map(([name, label]) => <label key={name} className="field"><span>{label}</span><input name={name} type="text" required={name === 'project'} defaultValue={settings.titleBlock?.[name] ?? ''} /></label>)}
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
      <div className="dialog-buttons">
        {onDone && <button type="button" className="button" onClick={onDone}>Annuler</button>}
        <button type="submit" className="button is-main">Enregistrer</button>
      </div>
    </form>
  )
}
