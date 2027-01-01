import { useEffect, useMemo, useRef, useState } from 'react'
import type { Corners, Look, Size, Source } from '../../sheets/types'
import { COLOUR } from '../draft/constants'
import { toScreen } from '../draft/view'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import { Switch } from '../parts/switch'
import { createStore, useStore } from '../store'
import { turned, TRIAL, wholeOf } from './arrivals'
import { createCropping } from './cropping'
import type { Drawer } from './drawer'
import { boxOf, FLAT, fromSheet } from './flat'
import type { Guest } from './lightbox'
import { clear, paintHandle, TABLE } from './marks'
import { Table } from './table'
import { useAddress } from './use-picture'
import { onScreen } from '../../sheets/place'

interface CropProps {
  name: string
  file: Blob
  source: Source
  drawer: Drawer
  /** Gives the reason in French when the change is refused, or null. */
  onKeep(source: Source): Promise<string | null>
  onClose(): void
}

/** The four corners of a sheet on its photo, and how it then looks. */
export function Crop({ name, file, source, drawer, onKeep, onClose }: CropProps) {
  const [look, setLook] = useState<Look | null>(null)
  const [now, setNow] = useState(source)
  const [failure, setFailure] = useState<string | null>(null)
  const [isKeeping, setIsKeeping] = useState(false)
  const { darkroom } = drawer

  useEffect(() => {
    darkroom.look(file, source.page ?? 1).then(setLook, (error: Error) => setFailure(error.message))
  }, [darkroom, file, source.page])

  async function keep() {
    setIsKeeping(true)
    const reason = await onKeep(now).catch((error: Error) => error.message)
    setIsKeeping(false)
    setFailure(reason)
  }

  return (
    <div className="sheets-crop">
      <header className="sheets-header">
        <button type="button" className="icon-button" aria-label="Revenir sans changer" onClick={onClose}><Icon name="back" /></button>
        <h2>Coins de la feuille<small>{name}</small></h2>
        <button type="button" className="button is-main" disabled={!look || isKeeping} onClick={() => void keep()}>{isKeeping ? 'Redressement' : 'Garder'}</button>
      </header>
      {look
        ? <Corrected look={look} file={file} source={now} drawer={drawer} onChange={setNow} />
        : <p className="sheets-state" role="status">{failure ? typeset(failure) : "Ouverture de l'original"}</p>}
      {look && failure && <Dialog title="Cette feuille n'a pas changé" onClose={() => setFailure(null)}><p>{typeset(failure)}</p><div className="dialog-buttons"><button type="button" className="button" onClick={() => setFailure(null)}>Fermer</button></div></Dialog>}
    </div>
  )
}

interface CorrectedProps {
  look: Look
  file: Blob
  source: Source
  drawer: Drawer
  onChange(source: Source): void
}

function Corrected({ look, file, source, drawer, onChange }: CorrectedProps) {
  const latest = useRef({ source, onChange })
  latest.current = { source, onChange }
  const preview = useMemo(() => createStore<{ bitmap: ImageBitmap | null }>({ bitmap: null }), [look])
  const cropping = useMemo(
    () => createCropping(look.size, source.corners, (corners) => latest.current.onChange({ ...latest.current.source, corners })),
    [look],
  )
  const give = (corners: Corners) => {
    cropping.state.set({ corners })
    onChange({ ...source, corners })
  }

  useEffect(() => {
    let isOver = false
    void createImageBitmap(look.preview).then((bitmap) => {
      if (isOver) bitmap.close()
      else preview.set({ bitmap })
    })
    return () => {
      isOver = true
      preview.get().bitmap?.close()
      preview.set({ bitmap: null })
    }
  }, [look, preview])

  const guest = useMemo((): Guest => ({
    ...cropping.hands,
    box: () => boxOf(look.size),
    paint(pen, view, room) {
      clear(pen, room, TABLE)
      const { bitmap } = preview.get()
      if (bitmap) {
        pen.save()
        pen.transform(...onScreen(FLAT, look.size, view))
        pen.imageSmoothingQuality = 'high'
        pen.drawImage(bitmap, 0, 0, look.size.width, look.size.height)
        pen.restore()
      }
      const { corners, held } = cropping.state.get()
      const places = corners.map((corner) => fromSheet(view, look.size, corner))
      paintAround(pen, toScreen(view, [0, boxOf(look.size).maxY]), toScreen(view, [boxOf(look.size).maxX, 0]), places)
      places.forEach((place, i) => paintHandle(pen, place, held !== null && i === held))
    },
  }), [cropping, look, preview])

  return (
    <div className="sheets-desk">
      <Table label="Les quatre coins de la feuille, à tirer" guest={guest} stores={[cropping.state, preview]} />
      <section className="sheets-panel" aria-label="Feuille redressée">
        <Result file={file} source={source} drawer={drawer} />
        <p className="note is-quiet">{typeset("Tirez n'importe où : le coin le plus proche suit votre main. Deux doigts agrandissent la photo.")}</p>
        <div className="sheets-pair">
          <button type="button" className="button" onClick={() => give(wholeOf(look.size))}>Toute l'image</button>
          <button type="button" className="button" disabled={!look.found} onClick={() => look.found && give(look.found)}>Coins trouvés</button>
        </div>
        <button type="button" className="button sheets-turn" onClick={() => give(turned(source).corners)}>Tourner d'un quart</button>
        <Switch label="Éclaircir le papier" isOn={source.evened} onChange={(evened) => onChange({ ...source, evened })} />
        {look.advice.map(({ kind, text }) => <p key={kind} className="incomplete">{typeset(text)}</p>)}
      </section>
    </div>
  )
}

type Pen = Parameters<Guest['paint']>[0]

/** What is cut off is paler, and the edges of the sheet are drawn. */
function paintAround(pen: Pen, [left, top]: readonly [number, number], [right, bottom]: readonly [number, number], places: readonly (readonly [number, number])[]) {
  const around = () => {
    places.forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)))
    pen.closePath()
  }
  pen.beginPath()
  pen.rect(left, top, right - left, bottom - top)
  around()
  pen.fillStyle = 'rgb(250 248 243 / .62)'
  pen.fill('evenodd')
  pen.beginPath()
  around()
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 2
  pen.stroke()
}

/** The sheet as it will be. The former one stays until the new one is ready. */
function Result({ file, source, drawer }: { file: Blob; source: Source; drawer: Drawer }) {
  const made = useMemo(() => createStore<{ picture: Blob | null; size: Size | null }>({ picture: null, size: null }), [])
  const [isWaiting, setIsWaiting] = useState(true)
  const [failure, setFailure] = useState<string | null>(null)
  useEffect(() => {
    let isOver = false
    setIsWaiting(true)
    drawer.darkroom.straighten(file, source, TRIAL).then(({ picture, size }) => {
      if (isOver) return
      made.set({ picture, size })
      setFailure(null)
      setIsWaiting(false)
    }, (error: Error) => { if (!isOver) setFailure(error.message) })
    return () => { isOver = true }
  }, [drawer, file, made, source])
  const address = useAddress(useStore(made, (state) => state.picture))
  return (
    <div className={`sheets-result${isWaiting ? ' is-waiting' : ''}`}>
      {address && <img src={address} alt="La feuille redressée" />}
      {failure && <p className="refusal" role="alert">{typeset(failure)}</p>}
    </div>
  )
}
