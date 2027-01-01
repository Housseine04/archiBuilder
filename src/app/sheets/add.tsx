import { useEffect, useMemo, useRef, useState } from 'react'
import type { Id } from '../../core/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { useStore } from '../store'
import { Sign } from '../draft/icons'
import { createArrivals, turned, type Arrival, type Arrivals } from './arrivals'
import { Crop } from './crop'
import type { Drawer } from './drawer'
import { optionsOf, showsOf, valueOf } from './shows'
import { useAddress } from './use-picture'

/** Everything that a tablet or a laptop calls a picture or a PDF. HEIC is named for the browsers that do not count it as a picture. */
const ACCEPTED = 'image/*,.heic,.heif,application/pdf,.pdf'

/** Two ways in: files and photos that exist, or a photo taken at once. */
export function AddButtons({ isMain, onFiles }: { isMain: boolean; onFiles(files: File[]): void }) {
  const taken = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])]
    // The same file can be chosen again.
    event.target.value = ''
    if (files.length > 0) onFiles(files)
  }
  return (
    <div className="sheets-ways">
      <label className={`button${isMain ? ' is-main' : ''}`}>Ajouter des feuilles<input type="file" multiple accept={ACCEPTED} onChange={taken} /></label>
      <label className="button">Prendre une photo<input type="file" accept="image/*" capture="environment" onChange={taken} /></label>
    </div>
  )
}

interface AddProps {
  drawer: Drawer
  /** What was chosen first. More can be added here. */
  files: readonly File[]
  onDone(first: Id | null): void
}

/** The photos and pages that are about to be added: which ones, how they are turned, and what they show. */
export function Add({ drawer, files, onDone }: AddProps) {
  const { desk } = useWorkshop()
  const arrivals = useMemo(() => createArrivals(drawer, Object.keys(desk.state.get().project.sheets).length), [drawer, desk])
  const { cards, adding } = useStore(arrivals.state, (state) => state)
  const [cropped, setCropped] = useState<Id | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const given = useRef<readonly File[] | null>(null)

  useEffect(() => {
    if (given.current !== files) arrivals.take(files)
    given.current = files
  }, [arrivals, files])

  const kept = cards.filter(({ isKept, source }) => isKept && source)
  const isLooking = cards.some(({ look, failure: why }) => !look && !why)
  const crop = cards.find(({ id }) => id === cropped)

  async function finish() {
    setFailure(null)
    try {
      const commands = await arrivals.finish()
      const reason = desk.run(commands.length > 1 ? `${commands.length} feuilles ajoutées` : 'Feuille ajoutée', commands)
      if (reason === null) onDone(kept[0]?.id ?? null)
      else setFailure(reason)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    }
  }

  if (crop?.source) {
    return (
      <Crop
        name={crop.name} file={crop.file} source={crop.source} drawer={drawer} onClose={() => setCropped(null)}
        onKeep={(source) => {
          arrivals.recut(crop.id, source)
          setCropped(null)
          return Promise.resolve(null)
        }}
      />
    )
  }

  return (
    <div className="sheets-add">
      <header className="sheets-header">
        <button type="button" className="icon-button" aria-label="Revenir sans ajouter" disabled={adding !== null} onClick={() => { arrivals.dispose(); onDone(null) }}><Icon name="back" /></button>
        <h2>Feuilles à ajouter</h2>
        {cards.length > 1 && (
          <button type="button" className="link" onClick={() => { const all = kept.length < cards.filter(({ source }) => source).length; for (const { id, source } of cards) if (source) arrivals.change(id, { isKept: all }) }}>
            {kept.length < cards.filter(({ source }) => source).length ? 'Tout choisir' : 'Ne rien choisir'}
          </button>
        )}
      </header>
      <ul className="sheets-cards">{cards.map((card) => <Card key={card.id} card={card} arrivals={arrivals} onCrop={() => setCropped(card.id)} />)}</ul>
      <footer className="sheets-foot">
        {failure && <p className="refusal" role="alert">{typeset(failure)}</p>}
        <p role="status">{adding ? `Redressement de la feuille ${Math.min(adding.done + 1, adding.all)} sur ${adding.all}` : isLooking ? 'Recherche des feuilles dans les images' : ''}</p>
        <label className={`button${adding ? ' is-off' : ''}`}>Autres fichiers<input type="file" multiple accept={ACCEPTED} disabled={adding !== null} onChange={(event) => { arrivals.take([...(event.target.files ?? [])]); event.target.value = '' }} /></label>
        <button type="button" className="button is-main" disabled={kept.length === 0 || isLooking || adding !== null} onClick={() => void finish()}>
          {kept.length > 1 ? `Ajouter ${kept.length} feuilles` : 'Ajouter la feuille'}
        </button>
      </footer>
    </div>
  )
}

function Card({ card, arrivals, onCrop }: { card: Arrival; arrivals: Arrivals; onCrop(): void }) {
  const project = useDesk((state) => state.project)
  const address = useAddress(card.picture)
  const { id, source, name, isKept, look, failure, shows } = card
  const options = optionsOf(project)
  return (
    <li className={`sheets-card${isKept ? '' : ' is-out'}`}>
      <button type="button" className="sheets-picture" role="checkbox" aria-checked={isKept} aria-label={`Ajouter ${name}`} disabled={!source} onClick={() => arrivals.change(id, { isKept: !isKept })}>
        {address ? <img src={address} alt="" /> : <span>{failure ? '' : 'Ouverture'}</span>}
        {source && <i aria-hidden="true" />}
      </button>
      {failure
        ? <p className="refusal" role="alert"><strong>{name}</strong><br />{typeset(failure)}</p>
        : source && (
          <>
            {look!.advice.map(({ kind, text }) => <p key={kind} className="incomplete">{typeset(text)}</p>)}
            <div className="sheets-tools">
              <button type="button" onClick={() => arrivals.recut(id, turned(source))}><Sign name="turn" />Tourner</button>
              <button type="button" onClick={onCrop}><Icon name="fit" />Coins</button>
            </div>
            <TextField label="Nom" value={name} onChange={(next) => { arrivals.change(id, { name: next }); return next ? null : 'Il faut un nom.' }} />
            {options.length > 0 && (
              <SelectField
                label="Montre" options={options} value={valueOf(shows)} none={{ name: 'À dire plus tard', onChoose: () => arrivals.change(id, { shows: showsOf(null) }) }}
                onChange={(value) => arrivals.change(id, { shows: showsOf(value) })}
              />
            )}
          </>
        )}
    </li>
  )
}
