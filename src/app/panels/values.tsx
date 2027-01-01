import { useRef, useState } from 'react'
import { known } from '../../core/values'
import { useDesk, useShelf } from '../context'
import { Icon } from '../parts/icons'
import { assembliesPage } from './assemblies'
import { FinishesPage } from './finishes'
import { AddGlobal, GlobalPage } from './globals'
import { AddLevel, LevelPage } from './levels'
import { LibraryPage } from './library'
import { usePanel } from './pages'
import { GlobalField, LevelField } from './param-field'

/** The values that the whole building follows. */
export function ValuesPanel() {
  const { globals, levels, assemblies, finishes } = useDesk((state) => state.project)
  const mine = useShelf((state) => state.library.length)
  const { open } = usePanel()
  const [adding, setAdding] = useState<'level' | 'global' | null>(null)
  // The highest first, as when it was first seen here: a row never leaves the finger that changes it.
  const ranks = useRef(new Map<string, number>())
  const rankOf = (id: string) => {
    if (!ranks.current.has(id)) ranks.current.set(id, known(levels[id]!.elevation) ?? Infinity)
    return ranks.current.get(id)!
  }
  const sorted = Object.values(levels).sort((a, b) => rankOf(b.id) - rankOf(a.id))
  const more = [
    { name: 'Compositions', count: Object.keys(assemblies).length, page: assembliesPage },
    { name: 'Finitions', count: Object.keys(finishes).length, page: { title: () => 'Finitions', view: <FinishesPage /> } },
    { name: 'Ma bibliothèque', count: mine, page: { title: () => 'Ma bibliothèque', view: <LibraryPage /> } },
  ]
  return (
    <>
      <ul className="rows is-more">
        {more.map(({ name, count, page }) => (
          <li key={name}><button type="button" onClick={() => open(page)}>{name}<span className="figure">{count}<Icon name="next" /></span></button></li>
        ))}
      </ul>
      <h3>Niveaux</h3>
      {sorted.map(({ id }) => <LevelField key={id} id={id} onOpen={() => open({ title: (now) => now.levels[id]?.name ?? null, view: <LevelPage id={id} /> })} />)}
      <button type="button" className="link" onClick={() => setAdding('level')}>Ajouter un niveau</button>
      <h3>Valeurs partagées</h3>
      {Object.values(globals).map(({ id }) => <GlobalField key={id} id={id} onOpen={() => open({ title: (now) => now.globals[id]?.name ?? null, view: <GlobalPage id={id} /> })} />)}
      <button type="button" className="link" onClick={() => setAdding('global')}>Ajouter une valeur partagée</button>
      {adding === 'level' && <AddLevel onClose={() => setAdding(null)} />}
      {adding === 'global' && <AddGlobal onClose={() => setAdding(null)} />}
    </>
  )
}
