import { useMemo, useState } from 'react'
import type { Id, Point, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { notesOn } from '../../sheets/notes'
import { recut } from '../../sheets/record'
import type { SheetFile } from '../../sheets/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Add, AddButtons } from './add'
import { Align } from './align'
import { Crop } from './crop'
import type { Drawer } from './drawer'
import { Reader } from './reader'
import './sheets.css'
import { nameOf } from './shows'
import { useAddress, useSmall } from './use-picture'

interface SheetsProps {
  /** One for each open project: the plan uses the same one for what lies under it. */
  drawer: Drawer
  /** A place to show first, such as the origin of a value. */
  focus?: { sheet: Id; at?: Point | undefined } | null
}

type Doing = { what: 'add'; files: readonly File[] } | { what: 'crop'; file: SheetFile } | { what: 'align' } | null

/** The architect's own drawings: added, straightened, read, and put in their place. */
export function Sheets({ drawer, focus = null }: SheetsProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const [chosen, setChosen] = useState<Id | null>(focus?.sheet ?? null)
  /** On a phone the list and the sheet take turns. */
  const [isReading, setIsReading] = useState(focus !== null)
  const [doing, setDoing] = useState<Doing>(null)
  // A sheet without a picture, known by its name only, can still be written down in the project.
  const all = Object.values(project.sheets)
  const open = (chosen !== null ? find(project.sheets, chosen) : undefined) ?? all.find(({ size }) => size) ?? all[0]
  const note = useMemo(() => (focus && focus.sheet === open?.id ? noteAt(project, focus) : null), [focus, open?.id])
  const add = (files: readonly File[]) => setDoing({ what: 'add', files })

  if (doing?.what === 'add') {
    return (
      <Add
        drawer={drawer} files={doing.files} onDone={(first) => {
          setDoing(null)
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
          <p className="note is-quiet">Pour une photo nette, tenez l'iPad au-dessus de la feuille et remplissez l'image avec elle.</p>
        </div>
      </div>
    )
  }
  if (doing?.what === 'crop' && open.source) {
    return (
      <Crop
        name={open.name} file={doing.file.original} source={open.source} drawer={drawer} onClose={() => setDoing(null)}
        onKeep={async (source) => {
          const { size, picture, small } = await drawer.darkroom.straighten(doing.file.original, source, Infinity)
          await drawer.keep(open.id, { ...doing.file, source, straight: picture, small })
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
        <ul>
          {all.map((sheet) => (
            <li key={sheet.id}><Row sheet={sheet} drawer={drawer} isOpen={sheet === open} onOpen={() => { setChosen(sheet.id); setIsReading(true) }} /></li>
          ))}
        </ul>
      </nav>
      {open.size
        ? (
          <Reader
            key={open.id} sheet={open} drawer={drawer} note={note} onBack={() => setIsReading(false)}
            onCorners={() => void drawer.open(open).then((file) => file && setDoing({ what: 'crop', file }))} onAlign={() => setDoing({ what: 'align' })}
          />
        )
        : <p className="sheets-state">{typeset(`« ${open.name} » est citée dans le projet, mais son image n'a pas été ajoutée.`)}</p>}
    </div>
  )
}

/** The figure that lies at a place of a sheet. */
const noteAt = (project: Parameters<typeof notesOn>[0], { sheet, at }: NonNullable<NonNullable<SheetsProps['focus']>>) =>
  notesOn(project, sheet).find((one) => at && one.at?.some((place) => place[0] === at[0] && place[1] === at[1]))?.id ?? null

function Row({ sheet, drawer, isOpen, onOpen }: { sheet: Sheet; drawer: Drawer; isOpen: boolean; onOpen(): void }) {
  const project = useDesk((state) => state.project)
  const address = useAddress(useSmall(drawer, sheet))
  return (
    <button type="button" className="sheets-row" aria-current={isOpen} onClick={onOpen}>
      <span className="sheets-small">{address && <img src={address} alt="" />}</span>
      <span>{sheet.name}<small>{nameOf(project, sheet.shows)}</small>{sheet.size && !sheet.placed && <small>Échelle à donner</small>}</span>
    </button>
  )
}
