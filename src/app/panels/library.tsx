import { useEffect, useState } from 'react'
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
import { useStore } from '../store'
import { PATTERNS } from './finish-names'
import { sizeText } from './item-commands'
import { RemovalDialog } from './removal'
import { useRun } from './run'
import { newId } from './value-commands'

/** What the architect keeps for every project: with the account when somebody is signed in, and always on this device. */
export function LibraryPage() {
  const { shelf, online } = useWorkshop()
  /** Null where there is no account at all. */
  const isIn = useStore(online.account.state, ({ me }) => me && me.isSignedIn)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const unsent = useStore(online.library.state, (state) => state.refusal)
  // What another device kept a moment ago.
  useEffect(() => { void online.library.refresh() }, [online])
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
      <p className="note is-quiet">{isIn ? 'Elle suit votre compte : la même sur tous vos appareils, pour tous vos projets. Cet appareil en garde une copie, pour travailler sans connexion.' : `Gardée sur cet appareil, pour tous vos projets.${isIn === false ? ' Connectez-vous pour la retrouver sur vos autres appareils.' : ''}`} Une finition ou un meuble y entre depuis sa propre page.</p>
      {isIn && isLost && <p className="note">Sans connexion, ce que vous changez ici partira à son retour.</p>}
      {isIn && unsent && <p className="refusal" role="alert">{typeset(`${unsent} En attendant, elle reste sur cet appareil.`)}</p>}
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
