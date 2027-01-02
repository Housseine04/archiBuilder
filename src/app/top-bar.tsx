import { Suspense, useEffect, useRef, useState } from 'react'
import { useDesk, useShelf, useStage, useWorkshop } from './context'
import { EXAMPLES } from './examples'
import { useNavigation } from './navigation'
import { typeset } from './number'
import type { PartEntry } from './part'
import { PARTS } from './part-list'
import { Icon } from './parts/icons'
import { NameDialog } from './parts/name-dialog'
import { needsCopy, saveCopy, saveCopyOf, uncopiedText } from './projects/actions'
import { CopyKept, CopyOpen } from './projects/copy-dialog'
import { hasBeside } from './projects/file'
import { ResetDialog } from './projects/projects'
import { SettingsDialog } from './projects/settings-form'
import { useStore } from './store'

/** The visit is not a screen of its own: the maquette is seen from inside, and one comes back to where one was. */
export type Screen = 'sheets' | 'draft' | 'maquette' | 'plans'
export type Tab = Screen | 'visit'

const TABS: Array<{ id: Tab; name: string }> = [...PARTS.flatMap(({ screen }) => screen ?? []), { id: 'draft', name: 'Dessin' }, { id: 'maquette', name: 'Maquette' }, { id: 'visit', name: 'Visite' }, { id: 'plans', name: 'Plans' }]

const ENTRIES = PARTS.flatMap(({ entries = [] }) => entries)

export function TopBar({ tab, onTab }: { tab: Screen; onTab(tab: Tab): void }) {
  const { desk } = useWorkshop()
  const canUndo = useDesk((state) => state.canUndo)
  const canRedo = useDesk((state) => state.canRedo)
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
        <button type="button" className="icon-button" aria-label="Annuler" disabled={!canUndo} onClick={desk.undo}><Icon name="undo" /></button>
        <button type="button" className="icon-button" aria-label="Rétablir" disabled={!canRedo} onClick={desk.redo}><Icon name="redo" /></button>
      </div>
    </header>
  )
}

function ProjectMenu() {
  const workshop = useWorkshop()
  const { shelf, online, desk, line, leave } = workshop
  const isHereAlone = useStore(online.account.state, ({ me }) => !line && me?.isSignedIn === true)
  const hasAccount = useStore(online.account.state, ({ me }) => me !== null)
  const { openPanel } = useNavigation()
  const example = useDesk((state) => state.example)
  const id = useDesk((state) => state.id)
  const name = useDesk((state) => state.project.name)
  const kept = useShelf((state) => (line ? undefined : state.all.get(id)))
  const [asked, setAsked] = useState<'settings' | 'rename' | 'copy' | 'reset' | null>(null)
  const [entry, setEntry] = useState<PartEntry | null>(null)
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
        {example ? <span className="project-kind">{EXAMPLES[example].name}</span> : isHereAlone && <span className="project-kind">Sur cet appareil</span>}
        <Icon name="down" />
      </button>
      <div id="project-menu" className="menu" popover="auto">
        <button type="button" onClick={choose(leave)}>Tous les projets</button>
        <hr />
        <button type="button" onClick={choose(() => setAsked('settings'))}>Réglages du projet</button>
        {!example && <button type="button" onClick={choose(() => setAsked('rename'))}>Renommer</button>}
        {kept && (
          <button type="button" onClick={choose(() => (hasBeside(kept.project) ? setAsked('copy') : void saveCopy(shelf, kept)))}>
            <span>Enregistrer une copie{isDue && <small>{uncopiedText(kept)}</small>}</span>
          </button>
        )}
        {line && <button type="button" onClick={choose(() => (hasBeside(desk.state.get().project) ? setAsked('copy') : void saveCopyOf(desk.state.get())))}>Enregistrer une copie</button>}
        {ENTRIES.filter(({ isFor }) => isFor(workshop)).map((entry) => (
          <button key={entry.name} type="button" onClick={choose(() => (typeof entry.opens === 'string' ? openPanel(entry.opens) : setEntry(entry)))}>{entry.name}</button>
        ))}
        {example && <button type="button" onClick={choose(() => setAsked('reset'))}>Revenir à l'exemple d'origine</button>}
        {!line && !example && hasAccount && <p className="note is-quiet">{typeset(`Les étapes, les versions et « Archiver » viennent avec « Mettre en ligne », dans la liste des projets${isHereAlone ? '' : ', une fois connecté'}.`)}</p>}
      </div>
      {asked === 'settings' && <SettingsDialog onClose={() => setAsked(null)} />}
      {asked === 'rename' && <NameDialog title="Renommer le projet" label="Nom du projet" name={name} onName={(next) => desk.run('Nom du projet', [{ do: 'rename', name: next }])} onClose={() => setAsked(null)} />}
      {asked === 'copy' && (kept ? <CopyKept shelf={shelf} all={[kept]} onClose={() => setAsked(null)} /> : <CopyOpen onClose={() => setAsked(null)} />)}
      {asked === 'reset' && <ResetDialog onClose={() => setAsked(null)} onReset={desk.reset} />}
      {entry && typeof entry.opens !== 'string' && <Suspense><entry.opens onClose={() => setEntry(null)} /></Suspense>}
    </>
  )
}
