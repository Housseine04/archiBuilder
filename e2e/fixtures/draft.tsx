import { createRoot } from 'react-dom/client'
import '../../src/app/app.css'
import { WorkshopContext, type Workshop } from '../../src/app/context'
import { Draft } from '../../src/app/draft/draft'
import { createStore } from '../../src/app/store'
import { analyse, createSession, emptyProject, type Command, type Project } from '../../src/project'
import { incompleteVilla, sampleVilla } from '../../src/samples/villa'

/** A page with only the drawing screen. `?incomplete` shows the villa with unknown values, `?storeys` a project with storeys and nothing drawn, `?empty` a new one. */
declare global {
  interface Window {
    /** The project as it is now, and what the screen has asked for. */
    project(): Project
    undo(): void
    run(commands: Command[]): string | null
    steps(): string[]
    asked: string[]
  }
}

const STOREYS: Command[] = [
  ...[['ground', 'RDC'], ['first', 'R+1']].flatMap(([id, name], order): Command[] => [
    { do: 'add', to: 'levels', entry: { id: `level-${id}`, name, elevation: { status: 'unknown' } } },
    { do: 'add', to: 'storeys', entry: { id: id!, name, order, level: `level-${id}` } },
  ]),
  {
    do: 'add', to: 'assemblies',
    entry: { id: 'block', name: 'Mur de 20', layers: [{ name: 'Bloc', role: 'structure', thickness: { status: 'confirmed', value: 0.2, origin: { kind: 'architect' } } }] },
  },
]

const asked = new URLSearchParams(location.search)
const session = createSession(asked.has('incomplete') ? incompleteVilla() : asked.has('storeys') || asked.has('empty') ? emptyProject('new', 'Nouveau projet') : sampleVilla())
if (asked.has('storeys')) session.run(STOREYS, { author: 'architect', label: 'Étages' })

const stateOf = () => ({ project: session.project, ...analyse(session.project) })
const state = createStore(stateOf())
const run = (label: string, commands: Command[]) => {
  const result = session.run(commands, { author: 'architect', label })
  if (!result.ok) return result.reason
  state.set(stateOf())
  return null
}
Object.assign(window, {
  asked: [],
  project: () => session.project,
  steps: () => session.history().filter(({ undone }) => !undone).map(({ label }) => label),
  run: (commands: Command[]) => run('Essai', commands),
  undo() {
    session.undo()
    state.set(stateOf())
  },
})

const ask = (what: string) => (about?: unknown) => { window.asked.push(typeof about === 'string' ? `${what} ${about}` : what) }
createRoot(document.getElementById('app')!).render(
  <WorkshopContext value={{ desk: { state, run }, stage: null } as unknown as Workshop}>
    <div className="app">
      <header className="top-bar"><div className="project"><span className="project-name">{session.project.name}</span></div></header>
      <main><Draft onMissing={ask('missing')} onValues={ask('values')} onStoreys={ask('storeys')} /></main>
    </div>
  </WorkshopContext>,
)
