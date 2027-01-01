import { useState } from 'react'
import { metres, quoted } from '../../core/french'
import { useDesk } from '../context'
import { Icon } from '../parts/icons'
import { NameDialog } from '../parts/name-dialog'
import { counted, followers } from '../sharing'
import { addAssembly, totalOf } from './assembly-commands'
import { assemblyPage } from './assembly'
import { usePanel, type Page } from './pages'
import { useRun } from './run'
import { newId } from './value-commands'

export const assembliesPage: Page = { title: () => 'Compositions', view: <AssembliesPage /> }

/** What walls, floors and roofs are made of. */
function AssembliesPage() {
  const project = useDesk((state) => state.project)
  const { open } = usePanel()
  const run = useRun()
  const [isAdding, setIsAdding] = useState(false)
  const assemblies = Object.values(project.assemblies)
  return (
    <>
      {assemblies.length === 0 && <p className="note">Une composition dit de quoi est fait un mur, un plancher ou un toit. Il en faut une pour dessiner.</p>}
      <ul className="rows">
        {assemblies.map((assembly) => {
          const total = totalOf(project, assembly)
          return (
            <li key={assembly.id}>
              <button type="button" onClick={() => open(assemblyPage(assembly.id))}>
                <span>{assembly.name}<small>{counted(followers(project, 'assemblies', assembly.id).length)}</small></span>
                <span className="figure">{total === null ? '?' : metres(total)}<Icon name="next" /></span>
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="button is-wide" onClick={() => setIsAdding(true)}>Ajouter une composition</button>
      {isAdding && (
        <NameDialog
          title="Ajouter une composition" label="Nom de la composition" name="" action="Ajouter" onClose={() => setIsAdding(false)}
          onName={(name) => {
            const id = newId()
            const reason = run(`Composition ${quoted(name)}`, [addAssembly(id, name)])
            if (!reason) open(assemblyPage(id))
            return reason
          }}
        />
      )}
    </>
  )
}
