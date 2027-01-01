import { useState } from 'react'
import { quoted } from '../../core/french'
import { modelOf } from '../../library'
import { useDesk, useShelf, useWorkshop } from '../context'
import { isSameLook } from '../facade'
import type { Mine } from '../keep'
import { typeset } from '../number'
import { Menu } from '../parts/menu'
import { NameDialog } from '../parts/name-dialog'
import { useRefusal } from '../parts/refusal'
import { Swatch } from '../parts/swatch'
import { PATTERNS } from './finish-names'
import { sizeText } from './item-commands'
import { RemovalDialog } from './removal'
import { useRun } from './run'
import { newId } from './value-commands'

/** What the architect keeps for every project on this device. */
export function LibraryPage() {
  const { shelf } = useWorkshop()
  const library = useShelf((state) => state.library)
  const finishes = useDesk((state) => state.project.finishes)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [renaming, setRenaming] = useState<Mine | null>(null)
  const [removing, setRemoving] = useState<Mine | null>(null)
  const sorted = [...library].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))

  const take = (mine: Mine) => mine.kind !== 'finish' || Object.values(finishes).some((one) => isSameLook(one, mine.finish)) ? [] : [{
    name: 'Ajouter au projet',
    onChoose: () => tell(run(`Finition ${quoted(mine.name)}`, [{ do: 'add', to: 'finishes', entry: { id: newId(), name: mine.name, ...mine.finish } }])),
  }]
  const list = (title: string, kind: Mine['kind']) => {
    const own = sorted.filter((one) => one.kind === kind)
    return own.length > 0 && (
      <>
        <h3>{title}</h3>
        <ul className="rows">
          {own.map((mine) => (
            <li key={mine.id}>
              <div className="with-swatch">
                {mine.kind === 'finish' ? <Swatch finish={mine.finish} /> : mine.kind === 'item' && <i className="swatch" style={{ background: mine.item.colour }} />}
                <span>{mine.name}<small>{mine.kind === 'finish' ? PATTERNS[mine.finish.pattern] : mine.kind === 'style' ? 'Pour les prochains projets' : [modelOf(mine.item.model)?.name, sizeText(mine.item)].filter(Boolean).join(', ')}</small></span>
              </div>
              <Menu label={`Actions sur ${mine.name}`} actions={[...take(mine), { name: 'Renommer', onChoose: () => setRenaming(mine) }, { name: 'Supprimer', onChoose: () => setRemoving(mine) }]} />
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <p className="note is-quiet">Gardée sur cet appareil, pour tous vos projets. Une finition ou un meuble y entre depuis sa propre page.</p>
      {library.length === 0 && <p className="note">Elle est encore vide.</p>}
      {list('Finitions', 'finish')}
      {list('Mobilier', 'item')}
      {list('Style des dessins', 'style')}
      {refusal}
      {renaming && <NameDialog title="Renommer" label="Nom" name={renaming.name} onName={(name) => { shelf.keepMine({ ...renaming, name }); return null }} onClose={() => setRenaming(null)} />}
      {removing && (
        <RemovalDialog title={typeset(`Supprimer ${quoted(removing.name)} de votre bibliothèque ?`)} onRemove={() => shelf.forgetMine(removing.id)} onClose={() => setRemoving(null)}>
          {typeset('Vos projets ne changent pas. « Annuler » ne fera pas revenir ce que vous supprimez ici.')}
        </RemovalDialog>
      )}
    </>
  )
}
