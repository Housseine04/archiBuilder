import { useEffect, useRef, useState } from 'react'
import { useDesk, useShelf, useStage, useWorkshop } from './context'
import { EXAMPLES } from './examples'
import { Icon } from './parts/icons'
import { NameDialog } from './parts/name-dialog'
import { needsCopy, saveCopy, uncopiedText } from './projects/actions'
import { ResetDialog } from './projects/projects'
import { SettingsDialog } from './projects/settings-form'

/** The visit is not a screen of its own: the maquette is seen from inside, and one comes back to where one was. */
export type Screen = 'draft' | 'maquette' | 'plans'
export type Tab = Screen | 'visit'

const TABS: Array<{ id: Tab; name: string }> = [{ id: 'draft', name: 'Dessin' }, { id: 'maquette', name: 'Maquette' }, { id: 'visit', name: 'Visite' }, { id: 'plans', name: 'Plans' }]

const TROUBLE = {
  refused: 'Changements non gardés sur cet appareil',
  overtaken: 'Projet modifié dans un autre onglet : votre dernier changement est à refaire',
}

export function TopBar({ tab, onTab }: { tab: Screen; onTab(tab: Tab): void }) {
  const { desk } = useWorkshop()
  const canUndo = useDesk((state) => state.canUndo)
  const canRedo = useDesk((state) => state.canRedo)
  const keeping = useShelf((state) => state.keeping)
  const canVisit = useStage((state) => state.picture === 'shown' && state.canVisit)
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      // Behind the list of the projects, nothing changes.
      if (bar.current?.closest('[inert]')) return
      // A field takes back its own letters.
      if (event.target instanceof HTMLInputElement && ['text', 'search'].includes(event.target.type)) return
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
    <header ref={bar} className="top-bar">
      <ProjectMenu />
      <nav className="tabs" aria-label="Écrans">
        {TABS.map(({ id, name }) => (
          <button key={id} id={`tab-${id}`} type="button" aria-current={id === tab ? 'page' : undefined} disabled={id === 'visit' && !canVisit} onClick={() => onTab(id)}>{name}</button>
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
  const { shelf, desk, leave } = useWorkshop()
  const example = useDesk((state) => state.example)
  const id = useDesk((state) => state.id)
  const name = useDesk((state) => state.project.name)
  const kept = useShelf((state) => state.all.get(id))
  const [asked, setAsked] = useState<'settings' | 'rename' | 'reset' | null>(null)
  const isDue = kept !== undefined && needsCopy(kept)
  const close = () => document.getElementById('project-menu')?.hidePopover()
  const choose = (does: () => void) => () => {
    close()
    does()
  }
  return (
    <>
      <button type="button" className={`project${isDue ? ' is-due' : ''}`} popoverTarget="project-menu">
        <span className="project-name">{name}</span>
        {example && <span className="project-kind">{EXAMPLES[example].name}</span>}
        <Icon name="down" />
      </button>
      <div id="project-menu" className="menu" popover="auto">
        <button type="button" onClick={choose(leave)}>Tous les projets</button>
        <hr />
        <button type="button" onClick={choose(() => setAsked('settings'))}>Réglages du projet</button>
        {!example && <button type="button" onClick={choose(() => setAsked('rename'))}>Renommer</button>}
        {kept && (
          <button type="button" onClick={choose(() => void saveCopy(shelf, kept))}>
            <span>Enregistrer une copie{isDue && <small>{uncopiedText(kept.uncopied)}</small>}</span>
          </button>
        )}
        {example && <button type="button" onClick={choose(() => setAsked('reset'))}>Revenir à l'exemple d'origine</button>}
      </div>
      {asked === 'settings' && <SettingsDialog onClose={() => setAsked(null)} />}
      {asked === 'rename' && <NameDialog title="Renommer le projet" label="Nom du projet" name={name} onName={(next) => desk.run('Nom du projet', [{ do: 'rename', name: next }])} onClose={() => setAsked(null)} />}
      {asked === 'reset' && <ResetDialog onClose={() => setAsked(null)} onReset={desk.reset} />}
    </>
  )
}
