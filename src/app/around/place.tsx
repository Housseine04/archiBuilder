import { useEffect, useRef, useState } from 'react'
import { findAddress, type Address, type Found } from '../../around/address'
import { ADDRESS_LEAVES, ALL_SEE, MAPS_LEAVE, PLAN_LEAVES } from '../../around/disclose'
import type { Globe } from '../../around/frame'
import { NoRealVolumes, type Ask } from '../../around/read/net'
import { read, typeset } from '../number'
import { Choice } from '../parts/choice'
import { Dialog } from '../parts/dialog'
import { useRefusal } from '../parts/refusal'
import { pairOf } from '../projects/settings-fields'
import type { AroundBench } from './bench'
import { Chart } from './chart'
import { Leaves } from './leaves'

const WAYS = [{ value: 'address', name: 'Adresse' }, { value: 'pin', name: 'Plan' }, { value: 'figures', name: 'Coordonnées' }] as const
type Way = (typeof WAYS)[number]['value']
const ADDRESS = [['street', 'Rue'], ['number', 'Numéro'], ['postCode', 'Code postal']] as const

/** An address of the register, or a place without a name. */
interface Chosen {
  at: Globe
  label: string | null
}

const fetchAlone: Ask = (url, init) => fetch(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer' } as RequestInit)
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
/** To about a metre. */
const figuresOf = ({ latitude, longitude }: Globe) => [latitude, longitude].map((v) => v.toFixed(5).replace('.', ',').replace('-', '−')).join(' ; ')

interface PlaceDialogProps {
  bench: AroundBench
  onClose(): void
}

/** Where the building is, in one of three ways, then the collection of everything around it. */
export function PlaceDialog({ bench, onClose }: PlaceDialogProps) {
  const { location, around } = bench.desk.state.get().project.settings
  const [way, setWay] = useState<Way>('address')
  const [chosen, setChosen] = useState<Chosen | null>(location && { at: { latitude: location.latitude, longitude: location.longitude }, label: location.name ?? null })
  const [share, setShare] = useState<number | null>(null)
  const [isWithoutVolumes, setIsWithoutVolumes] = useState(false)
  const { tell, refusal } = useRefusal()
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const choose = (at: Chosen | null) => {
    setChosen(at)
    tell(null)
  }

  async function collect(isSimple: boolean) {
    if (!chosen) return
    const control = new AbortController()
    stop.current = control
    tell(null)
    setIsWithoutVolumes(false)
    setShare(0)
    try {
      await bench.collect(chosen.at, { isSimple, signal: control.signal, progress: setShare })
      onClose()
    } catch (error) {
      setShare(null)
      if (control.signal.aborted) return
      tell(messageOf(error))
      setIsWithoutVolumes(error instanceof NoRealVolumes)
    }
  }

  return (
    <Dialog title="Où se trouve le bâtiment ?" isWide onClose={onClose}>
      <div className="around-place">
        <div>
          {share === null ? (
            <>
              <Choice<Way> label="Comment indiquer le lieu" options={WAYS} value={way} onChange={setWay} />
              {way === 'address' && <AddressForm onChoose={choose} />}
              {way === 'pin' && <PinPlan bench={bench} pin={chosen?.at ?? null} onPin={(at) => choose({ at, label: null })} />}
              {way === 'figures' && <Figures at={chosen?.at ?? null} onChoose={choose} />}
            </>
          ) : (
            <div role="status">
              <progress className="progress" value={share} aria-label="Cartes reçues" />
              <p className="note">Les cartes arrivent : entre 1 et 15 Mo.</p>
            </div>
          )}
        </div>
        <div className="around-chosen">
          <p>{chosen ? typeset(chosen.label ?? figuresOf(chosen.at)) : 'Aucun lieu choisi.'}{chosen?.label && <small>{figuresOf(chosen.at)}</small>}</p>
          {share === null && <Leaves items={MAPS_LEAVE} more={ALL_SEE} />}
          {around && share === null && <p className="note is-quiet">Les alentours actuels seront remplacés. À moins de 250 m, la position du bâtiment et vos corrections restent.</p>}
          {refusal}
          <div className="dialog-buttons">
            {share === null ? <button type="button" className="button" onClick={onClose}>Annuler</button> : <button type="button" className="button" onClick={() => stop.current?.abort()}>Arrêter</button>}
            {isWithoutVolumes && share === null && <button type="button" className="button" onClick={() => void collect(true)}>Continuer avec des volumes simples</button>}
            <button type="button" className="button is-main" disabled={!chosen || share !== null} onClick={() => void collect(false)}>Chercher les alentours</button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function AddressForm({ onChoose }: { onChoose(chosen: Chosen | null): void }) {
  const [address, setAddress] = useState<Address>({ street: '', number: '', postCode: '' })
  const [found, setFound] = useState<Found[] | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const { tell, refusal } = useRefusal()
  const isReady = Object.values(address).every((text) => text.trim() !== '')

  const pick = ({ at, label }: Found) => {
    setPicked(label)
    onChoose({ at, label })
  }

  async function search(event: React.FormEvent) {
    event.preventDefault()
    if (!isReady || isBusy) return
    setIsBusy(true)
    tell(null)
    try {
      const places = await findAddress(fetchAlone, address)
      setFound(places)
      setPicked(null)
      if (places.length === 1) pick(places[0]!)
    } catch (error) {
      tell(messageOf(error))
    }
    setIsBusy(false)
  }

  return (
    <form className="around-address" onSubmit={(event) => void search(event)}>
      <div className="stack">
        {ADDRESS.map(([name, label]) => (
          <label key={name} className="field">
            <span>{label}</span>
            <input
              type="text" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" inputMode={name === 'postCode' ? 'numeric' : 'text'} value={address[name]}
              onChange={(event) => { setAddress({ ...address, [name]: event.target.value }); setFound(null) }}
            />
          </label>
        ))}
        <button type="submit" className="button" disabled={!isReady || isBusy}>{isBusy ? 'Recherche…' : 'Chercher'}</button>
      </div>
      <div>
        <Leaves items={ADDRESS_LEAVES} />
        <p className="note is-quiet">En Belgique seulement. Ailleurs, utilisez le plan ou les coordonnées.</p>
      </div>
      {refusal}
      {found?.length === 0 && <p className="note" role="status">Le registre ne connaît pas cette adresse. Vérifiez l'orthographe et le code postal, ou placez un repère sur le plan.</p>}
      {found && found.length > 0 && (
        <ul className="rows" aria-label="Adresses trouvées">
          {found.map((one) => <li key={one.label}><button type="button" aria-pressed={one.label === picked} onClick={() => pick(one)}>{one.label}</button></li>)}
        </ul>
      )}
    </form>
  )
}

/** The plan asks a service as soon as it is seen: it waits for a word of the architect. */
function PinPlan({ bench, pin, onPin }: { bench: AroundBench; pin: Globe | null; onPin(at: Globe): void }) {
  const [isOpen, setIsOpen] = useState(false)
  if (isOpen) return <Chart chart={bench.chart} pin={pin} onPin={onPin} />
  return (
    <div className="around-before">
      <Leaves items={PLAN_LEAVES} />
      <button type="button" className="button" onClick={() => setIsOpen(true)}>Ouvrir le plan</button>
    </div>
  )
}

const FIGURES = [['latitude', 'Latitude'], ['longitude', 'Longitude']] as const

function Figures({ at, onChoose }: { at: Globe | null; onChoose(chosen: Chosen | null): void }) {
  const text = (value: number | undefined) => (value === undefined ? '' : String(Math.round(value * 1e6) / 1e6).replace('.', ','))
  const [typed, setTyped] = useState({ latitude: text(at?.latitude), longitude: text(at?.longitude) })

  function type(name: 'latitude' | 'longitude', value: string) {
    const pair = pairOf(value)
    const next = pair ? { latitude: pair[0], longitude: pair[1] } : { ...typed, [name]: value }
    setTyped(next)
    const [latitude, longitude] = [read(next.latitude), read(next.longitude)]
    const isPlace = latitude !== null && longitude !== null && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180
    onChoose(isPlace ? { at: { latitude, longitude }, label: null } : null)
  }

  return (
    <div className="stack">
      {FIGURES.map(([name, label]) => (
        <label key={name} className="field"><span>{label}</span><input type="text" autoComplete="off" inputMode="text" value={typed[name]} onChange={(event) => type(name, event.target.value)} /></label>
      ))}
      <p className="note is-quiet">En degrés. Vous pouvez coller les deux chiffres ensemble dans un seul champ. Rien ne quitte l'appareil avant « Chercher les alentours ».</p>
    </div>
  )
}
