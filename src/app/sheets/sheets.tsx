import { useState } from 'react'
import type { Id, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { recut } from '../../sheets/record'
import type { SheetFile } from '../../sheets/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import type { SheetPlace } from '../part'
import { later } from '../parts/later'
import { useReviewed } from '../reading/own'
import { useStore } from '../store'
import { Add, AddButtons } from './add'
import { Align } from './align'
import { createArrivals } from './arrivals'
import { Crop } from './crop'
import type { Drawer } from './drawer'
import { Interrupted } from './interrupted'
import { OnlineNotes } from './online-notes'
import { useSheetsSide } from './own'
import { Reader } from './reader'
import './sheets.css'
import { nameOf } from './shows'
import { useAddress, useSmall } from './use-picture'

/** What Claude read on a sheet, over it. */
const Review = later(() => import('../reading/review').then((file) => file.Review))

type Doing = { what: 'crop'; file: SheetFile } | { what: 'align' } | null

/** The architect's own drawings: added, straightened, read, and put in their place. `focus` is a place to show first, such as the origin of a value. */
export function Sheets({ focus }: { focus: SheetPlace | null }) {
  const { desk } = useWorkshop()
  const { drawer, adding, online } = useSheetsSide()
  const project = useDesk((state) => state.project)
  const arrivals = useStore(adding, (state) => state.arrivals)
  const [chosen, setChosen] = useState<Id | null>(focus?.sheet ?? null)
  /** On a phone the list and the sheet take turns. */
  const [isReading, setIsReading] = useState(focus !== null)
  /** What is about to be added waits behind the place that was asked for. */
  const [isAsked, setIsAsked] = useState(focus !== null)
  const [doing, setDoing] = useState<Doing>(null)
  /** Originals that were given back: the pictures are looked for again. */
  const [restored, setRestored] = useState(0)
  // A sheet without a picture, known by its name only, can still be written down in the project.
  const all = Object.values(project.sheets)
  const open = (chosen !== null ? find(project.sheets, chosen) : undefined) ?? all.find(({ size }) => size) ?? all[0]

  function add(files: readonly File[]) {
    setIsAsked(false)
    if (arrivals) return arrivals.take(files)
    const made = createArrivals(drawer, all.length)
    made.take(files)
    adding.set({ arrivals: made })
  }

  const reviewed = useReviewed(focus)
  const checked = reviewed === null ? undefined : find(project.sheets, reviewed)
  if (checked?.size) return <Review key={checked.id} sheet={checked} />

  if (arrivals && !(focus && isAsked)) {
    return (
      <Add
        drawer={drawer} arrivals={arrivals} onDone={(first) => {
          arrivals.dispose()
          adding.set({ arrivals: null })
          if (first === null) return
          setChosen(first)
          setIsReading(true)
        }}
      />
    )
  }
  if (!open) {
    return (
      <div className="sheets is-empty">
        <div>
          <h2>Vos feuilles</h2>
          <p>{typeset("Plans, coupes, façades : des PDF, des scans, ou des photos de feuilles posées sur une table. L'app les redresse, et vous y relevez les cotes.")}</p>
          <AddButtons isMain onFiles={add} />
          {online && <Interrupted online={online} sheets={project.sheets} onResume={add} />}
          <p className="note is-quiet">Pour une photo nette, tenez l'iPad au-dessus de la feuille et remplissez l'image avec elle.</p>
        </div>
      </div>
    )
  }
  if (doing?.what === 'crop' && open.source && open.file) {
    const { file } = open
    return (
      <Crop
        name={open.name} file={doing.file.original} source={open.source} drawer={drawer} onClose={() => setDoing(null)}
        onKeep={async (source) => {
          const { size } = await drawer.straighten(file.id, doing.file.original, source)
          const reason = desk.run(`Coins de ${open.name}`, recut(desk.state.get().project, open.id, source, size))
          if (reason === null) setDoing(null)
          return reason
        }}
      />
    )
  }
  if (doing?.what === 'align' && open.size) return <Align sheet={open} drawer={drawer} onClose={() => setDoing(null)} />

  return (
    <div className={`sheets${isReading ? ' is-reading' : ''}`}>
      <nav className="sheets-list" aria-label="Feuilles">
        <AddButtons isMain={false} onFiles={add} />
        {online && <Interrupted online={online} sheets={project.sheets} onResume={add} />}
        <ul>
          {all.map((sheet) => (
            <li key={sheet.id}><Row sheet={sheet} drawer={drawer} attempt={restored} isOpen={sheet === open} onOpen={() => { setChosen(sheet.id); setIsReading(true) }} /></li>
          ))}
        </ul>
        {online && <OnlineNotes online={online} sheets={project.sheets} />}
      </nav>
      {open.size
        ? (
          <Reader
            key={open.id} sheet={open} drawer={drawer} at={(focus?.sheet === open.id && focus.at) || null} attempt={restored} onRestored={() => setRestored(restored + 1)} onBack={() => { setIsReading(false); setIsAsked(false) }}
            onCorners={() => void drawer.open(open).then((file) => file && setDoing({ what: 'crop', file }))} onAlign={() => setDoing({ what: 'align' })}
          />
        )
        : <p className="sheets-state">{typeset(`« ${open.name} » est citée dans le projet, mais son image n'a pas été ajoutée.`)}</p>}
    </div>
  )
}

function Row({ sheet, drawer, attempt, isOpen, onOpen }: { sheet: Sheet; drawer: Drawer; attempt: number; isOpen: boolean; onOpen(): void }) {
  const project = useDesk((state) => state.project)
  const small = useSmall(drawer, sheet, attempt)
  const address = useAddress(small)
  return (
    <button type="button" className="sheets-row" aria-current={isOpen} onClick={onOpen}>
      <span className={`sheets-small${small === null ? ' is-empty' : ''}`}>{address ? <img src={address} alt="" /> : small === null && 'Sans image'}</span>
      <span>{sheet.name}<small>{nameOf(project, sheet.shows)}</small>{sheet.size && !sheet.placed && <small>Échelle à donner</small>}</span>
    </button>
  )
}
