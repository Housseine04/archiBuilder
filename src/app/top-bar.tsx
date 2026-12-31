import { useEffect, useState } from 'react'
import { useDesk, useStage, useWorkshop } from './context'
import { EXAMPLES, type ExampleId } from './examples'
import { Dialog } from './parts/dialog'
import { Icon } from './parts/icons'

export type Tab = 'maquette' | 'visit' | 'plans'

const TABS: Array<{ id: Tab; name: string }> = [{ id: 'maquette', name: 'Maquette' }, { id: 'visit', name: 'Visite' }, { id: 'plans', name: 'Plans' }]

const TROUBLE = {
  refused: 'Changements non gardés sur cet appareil',
  overtaken: 'Projet modifié dans un autre onglet : votre dernier changement est à refaire',
}

export function TopBar({ tab, onTab }: { tab: Tab; onTab(tab: Tab): void }) {
  const { desk } = useWorkshop()
  const canUndo = useDesk((state) => state.canUndo)
  const canRedo = useDesk((state) => state.canRedo)
  const keeping = useDesk((state) => state.keeping)
  const picture = useStage((state) => state.picture)

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      // A field takes back its own letters.
      if (event.target instanceof HTMLInputElement && event.target.type === 'text') return
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const does = key === 'y' || (key === 'z' && event.shiftKey) ? desk.redo : key === 'z' ? desk.undo : null
      if (!does) return
      event.preventDefault()
      does()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [desk])

  return (
    <header className="top-bar">
      <ProjectMenu />
      <nav className="tabs" aria-label="Écrans">
        {TABS.map(({ id, name }) => (
          <button key={id} type="button" aria-current={id === tab ? 'page' : undefined} disabled={id === 'visit' && picture !== 'shown'} onClick={() => onTab(id)}>{name}</button>
        ))}
      </nav>
      <div className="history">
        {keeping !== 'kept' && <p className="refusal" role="alert">{TROUBLE[keeping]}</p>}
        <button type="button" className="icon-button" aria-label="Annuler" disabled={!canUndo} onClick={desk.undo}><Icon name="undo" /></button>
        <button type="button" className="icon-button" aria-label="Rétablir" disabled={!canRedo} onClick={desk.redo}><Icon name="redo" /></button>
      </div>
    </header>
  )
}

function ProjectMenu() {
  const { desk } = useWorkshop()
  const example = useDesk((state) => state.example)
  const name = useDesk((state) => state.project.name)
  const [isAsking, setIsAsking] = useState(false)
  const close = () => document.getElementById('project-menu')?.hidePopover()
  return (
    <>
      <button type="button" className="project" popoverTarget="project-menu">
        <span className="project-name">{name}</span>
        <span className="project-kind">{EXAMPLES[example].name}</span>
        <Icon name="down" />
      </button>
      <div id="project-menu" className="menu" popover="auto">
        {(Object.keys(EXAMPLES) as ExampleId[]).map((id) => (
          <button key={id} type="button" aria-pressed={id === example} onClick={() => { close(); if (id !== example) desk.open(id) }}>
            {EXAMPLES[id].name}{id === example && <Icon name="check" />}
          </button>
        ))}
        <hr />
        <button type="button" onClick={() => { close(); setIsAsking(true) }}>Revenir à l'exemple d'origine</button>
      </div>
      {isAsking && (
        <Dialog title="Revenir à l'exemple d'origine ?" onClose={() => setIsAsking(false)}>
          <p>Vos changements et vos vues de cet exemple seront effacés.</p>
          <div className="dialog-buttons">
            <button type="button" className="button" onClick={() => setIsAsking(false)}>Garder mes changements</button>
            <button type="button" className="button is-main" onClick={() => { setIsAsking(false); desk.reset() }}>Tout effacer</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
