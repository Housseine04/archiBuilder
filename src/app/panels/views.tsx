import { useState } from 'react'
import { quoted } from '../../core/french'
import { useDesk, useWorkshop } from '../context'
import type { SavedView } from '../keep'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { AddElevation } from './add-elevation'
import { elevationPage } from './elevation'
import { usePanel } from './pages'
import { RemovalDialog } from './removal'

export function ViewsPanel({ onExport }: { onExport(): void }) {
  const { desk, stage } = useWorkshop()
  const elevations = useDesk((state) => state.project.elevations)
  const { open } = usePanel()
  const views = useDesk((state) => state.views)
  const [name, setName] = useState<string | null>(null)
  const [removing, setRemoving] = useState<SavedView | null>(null)

  function save() {
    const view = stage.view()
    if (view && name?.trim()) desk.saveViews([...views, { id: crypto.randomUUID(), name: name.trim(), ...view }])
    setName(null)
  }

  return (
    <>
      <ul className="rows">
        <li><button type="button" onClick={() => stage.goTo('street')}>Rue</button></li>
        <li><button type="button" onClick={() => stage.goTo('corner')}>Angle</button></li>
        <li><button type="button" onClick={() => stage.goTo('top')}>Dessus</button></li>
      </ul>
      <h3>Façades</h3>
      <ul className="rows">
        {Object.values(elevations).map((one) => (
          <li key={one.id}>
            <button type="button" onClick={() => stage.goTo({ elevation: one.towards })}>{one.name}</button>
            <button type="button" className="icon-button" aria-label={`Modifier ${one.name}`} onClick={() => open(elevationPage(one.id))}><Icon name="edit" /></button>
          </li>
        ))}
      </ul>
      <AddElevation onAdded={(id) => open(elevationPage(id))} />
      <h3>Mes vues</h3>
      {views.length > 0 && (
        <ul className="rows">
          {views.map((view) => (
            <li key={view.id}>
              <button type="button" onClick={() => stage.recall(view)}>{view.name}</button>
              <button type="button" className="icon-button" aria-label={`Supprimer la vue ${view.name}`} onClick={() => setRemoving(view)}><Icon name="remove" /></button>
            </li>
          ))}
        </ul>
      )}
      {name === null
        ? <button type="button" className="button" onClick={() => setName(`Vue ${views.length + 1}`)}>Garder cette vue</button>
        : (
          <form className="inline-form" onSubmit={(event) => { event.preventDefault(); save() }}>
            <input autoFocus type="text" aria-label="Nom de la vue" value={name} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setName(null) }} />
            <button type="submit" className="button is-main">Garder</button>
          </form>
        )}
      <button type="button" className="link" onClick={onExport}>Exporter cette vue en image</button>
      {removing && (
        <RemovalDialog title={typeset(`Supprimer la vue ${quoted(removing.name)} ?`)} onRemove={() => desk.saveViews(desk.state.get().views.filter(({ id }) => id !== removing.id))} onClose={() => setRemoving(null)}>
          {typeset('« Annuler » ne la fera pas revenir.')}
        </RemovalDialog>
      )}
    </>
  )
}
